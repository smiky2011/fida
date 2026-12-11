/* Unified Gear & Tackle Hub ("渔具中心": [🎒 我的装备箱 | 🏪 渔具小铺] × Visual Rig Flow Strip).
   Features:
   - Slim-UI light-pastel theme integration + 6 × 16px accent dots in header
   - Top Method Capsule Switcher (auto-synced to game.modeId) + [我的装备箱 | 渔具小铺] capsule
   - Interactive Visual Rig Flow Strip ("一线到底 · 可视化钓组装配链路条") with 5 pastel cards,
     plain-language summaries, Q-bounce spring micro-interactions, and Rod-Line Health Check pill
   - Crystal Sky-Blue Water Column Float Tuning Bench with 3 one-click presets & live underwater bait preview
   - 100% compatible data & equip/buy logic for rods, reels, lines, hooks, floats, lures, flies,
     live-bait bucket, seafood market, chum, top-ups, and big-game landing weapons. */

import {
  TEXT, MODES, SPECIES, LINES, BAITS, LURES, FLIES, REEL_KINDS,
  ROD_POWERS, rodPowerNear, BAITFISH, MARKET, TOPUPS, tackleFor
} from './content_slimshi.js';
import {
  GEAR, setGear, hookFor, lineDiameter, liftKgFor,
  ownsRod, buyRod, rodRatingFor
} from './gear_slimshi.js';
import { FLOAT_SKINS } from './tackle_slimshi.js';
import {
  profile, save, isDev, lineFor, recordMarket
} from './profile_slimshi.js';
import {
  baitBucket, hookLiveBait, designedEats, knownEats
} from './bait_slimshi.js';
import { sfx } from './audio_slimshi.js';
import {
  initSlimUI, renderSlimAccentPicker, springPop, syncRangeFill, createSlimTour
} from './slimui_slimshi.js';
import {
  createGearPreviewStudio, descriptorBadges, buildCurveBadge, stillAssetForDescriptor, studioToneForUrl
} from './gearpreview3d_slimshi.js';
import { gearCoutureCardUrl } from './customtex_slimshi.js';
import { getGlobalForecast, renderForecastBanner } from './liveevents_slimshi.js';

initSlimUI();

let lastHeroUrl = '';

const METHOD_KEYS = ['tai', 'lure', 'sea', 'fly', 'ice'];

const METHOD_ICONS = {
  tai: '🎐',
  lure: '🐟',
  sea: '🌊',
  fly: '🪶',
  ice: '❄️'
};

const CATEGORIES = [
  ['all', '✨ 全部总览', '✨ All Gear'],
  ['rods', '① 鱼竿', '① Rods'],
  ['lines', '② 渔轮与主线', '② Reels & Lines'],
  ['hooks', '③ 钩组与调漂', '③ Hooks & Float'],
  ['lures', '③ 拟饵与飞蝇', '③ Lures & Flies'],
  ['baits', '④ 饵料·活饵桶', '④ Baits & Bucket'],
  ['landing', '⑤ 起鱼利器', '⑤ Landing Gear']
];

function expandArmorySearchHay(raw) {
  const s = String(raw || '').toLowerCase();
  const extra = [];
  if (/minnow|米诺|jerkbait|plug/.test(s)) extra.push('米诺', 'minnow', '拟饵', '硬饵', 'plug', 'jerkbait');
  if (/softbait|软虫|grub/.test(s)) extra.push('软虫', '软饵', '拟饵', 'softbait');
  if (/popper|波爬|pencil|铅笔/.test(s)) extra.push('波爬', 'popper', '拟饵', '水面');
  if (/spinner|亮片/.test(s)) extra.push('亮片', 'spinner', '拟饵');
  if (/\bvib\b|lipless/.test(s)) extra.push('vib', '拟饵');
  if (/jig|铁板|metal jig/.test(s)) extra.push('铁板', 'jig', '拟饵', '海钓');
  if (/bloodworm|红虫|\bred\b/.test(s)) extra.push('红虫', 'bloodworm', '鱼饵', '饵');
  if (/worm|蚯蚓/.test(s)) extra.push('蚯蚓', '鱼饵', '饵');
  if (/corn|玉米/.test(s)) extra.push('玉米', '鱼饵', '饵');
  if (/dough|商品饵|面饵/.test(s)) extra.push('商品饵', '面饵', '鱼饵', '饵');
  if (/float|浮漂|立漂|孔雀|herabuna|红黄|红绿|红白|红橙|红黑|荧橙|漂尾/.test(s)) extra.push('浮漂', '立漂', '漂', 'herabuna', '调漂');
  if (/line|主线|尼龙|pe12|pe |号 ·|0\.\d号|\d+\.0号|20号|氟碳|carbon line/.test(s)) extra.push('碳线', '主线', '线', '渔线', '尼龙', '氟碳', 'pe');
  if (/reel|渔轮|纺车|水滴|鼓轮/.test(s)) extra.push('轮', '渔轮', 'reel');
  if (/rod|竿|调 |尺段/.test(s)) extra.push('竿', '鱼竿', '碳布');
  if (/fly|毛钩|若虫|飘带|干蝇/.test(s)) extra.push('飞蝇', '毛钩', '拟饵');
  return `${s} ${extra.join(' ')}`.trim().toLowerCase();
}

function rigStepCategoryForMode(modeId) {
  return modeId === 'lure' || modeId === 'fly' ? 'lures' : 'hooks';
}

function categoriesForMode(modeId) {
  const step3 = rigStepCategoryForMode(modeId);
  return CATEGORIES.filter(([k]) => k === 'all' || k === 'rods' || k === 'lines' || k === step3 || k === 'baits' || k === 'landing');
}

function normalizeWorkbenchCategory(modeId, rawCat) {
  const raw = String(rawCat || '').trim().toLowerCase();
  if (!raw || raw === 'all') return 'all';
  const aliasMap = {
    rod: 'rods',
    reel: 'lines',
    reels: 'lines',
    line: 'lines',
    hook: 'hooks',
    float: 'hooks',
    floats: 'hooks',
    lure: 'lures',
    fly: 'lures',
    flies: 'lures',
    bait: 'baits',
    bucket: 'baits',
    chum: 'baits',
    market: 'baits'
  };
  const cat = aliasMap[raw] || raw;
  if (cat === 'hooks' || cat === 'lures') return rigStepCategoryForMode(modeId);
  const allowed = new Set(['all', 'rods', 'lines', rigStepCategoryForMode(modeId), 'baits', 'landing']);
  return allowed.has(cat) ? cat : 'all';
}

const FLOAT_PRESETS = [
  {
    id: 'sensitive',
    tiao: 5,
    diao: 4,
    zh: '✨ 调灵·抓轻口',
    en: '✨ Sensitive · Light Bites',
    tipZh: '双饵轻触水底，鲫鱼/翘嘴轻吸一口立刻出干脆顿口',
    tipEn: 'Baits kiss bottom lightly — instant crisp drop on light bites'
  },
  {
    id: 'balanced',
    tiao: 4,
    diao: 2,
    zh: '⚖️ 万金油·通杀',
    en: '⚖️ All-Round · Classic 4-2',
    tipZh: '下饵躺底、上饵轻触，大小鱼通杀，新手老手最省心',
    tipEn: 'Classic 4-2 balance: one resting, one touching — catches everything'
  },
  {
    id: 'heavy',
    tiao: 6,
    diao: 2,
    zh: '⚓ 跑铅·防走水闹小鱼',
    en: '⚓ Heavy Bottom · Anti-Minnow',
    tipZh: '双饵稳稳躺底滤除小杂鱼碎口，专守鲤鱼/青鱼等谨慎大物',
    tipEn: 'Baits & lead anchored on bottom — filters minnows, targets big carp'
  }
];

const LANDING_MODES = [
  {
    id: 'auto',
    icon: '⚖️',
    shortZh: '智能分级起鱼',
    shortEn: 'Smart Auto-Select',
    subZh: '小鱼抄网 · 中鱼搭钩 · 巨物三叉',
    subEn: 'Net <5.5kg · Gaff 5.5–16kg · Trident ≥16kg',
    zh: '智能分级起鱼（推荐）',
    en: 'Smart Auto-Select (Recommended)',
    specZh: '<5.5kg 硅胶护鱼抄网 · 5.5–16kg 316海钓搭钩 · ≥16kg 钛金碳纤三叉起鱼器',
    specEn: '<5.5kg Silicone Net · 5.5–16kg 316 Sea Gaff · ≥16kg Ti-Gold Carbon Trident',
    descZh: '根据鱼体吨位自动派出最趁手的起鱼装备：中小鱼硅胶软网轻柔入护，中大掠食鱼下 316 不锈钢搭钩，巨物翻白祭出钛金碳纤三叉起鱼器稳锁上岸！',
    descEn: 'Automatically dispatches the ideal landing tool by catch weight: silicone net for standard fish, 316 stainless gaff for mid-size predators, and Ti-gold carbon trident for ≥16kg giants.'
  },
  {
    id: 'harpoon',
    icon: '🔱',
    shortZh: '钛金碳纤三叉',
    shortEn: 'Ti-Gold Trident',
    subZh: '≥5.0kg 大鱼翻白按空格稳锁',
    subEn: 'Deploy Ti-gold trident on ≥5.0kg trophies',
    zh: '钛金碳纤三叉起鱼器优先',
    en: 'Ti-Gold Carbon Trident Priority',
    specZh: '3K 哑光碳纤直柄 · CNC 缎面钛金三叉工作头 · 滚花不锈钢锁紧套（≥5.0kg 即可出击！）',
    specEn: '3K Matte Carbon Shaft · CNC Satin Ti-Brass Fork Head · Knurled M8 Ferrule (≥5.0kg)',
    descZh: '开启后，无论远海船钓还是水库/礁石岸钓，凡单尾 ≥5.0 kg 的大鱼翻白时，按【空格】即可出击钛金碳纤三叉起鱼器，利落稳锁巨物！',
    descEn: 'Deploys the CNC Ti-gold 3K carbon trident on any ≥5.0 kg trophy catch across boat and shore swims for decisive, authoritative landing!'
  },
  {
    id: 'gaff',
    icon: '🪝',
    shortZh: '316海钓搭钩',
    shortEn: '316 Sea Gaff',
    subZh: '4.5–25kg 提鱼钩杆利落起鱼',
    subEn: 'Crisp hoist for 4.5–25kg fish',
    zh: '316 不锈钢海钓提鱼钩杆优先',
    en: '316 Marine Hook Pole Priority',
    specZh: '3K 哑光碳纤直柄 · 防滑热缩握把 · 8mm 冷锻 316 不锈钢提鱼钩头（4.5–25kg 利落提鱼）',
    specEn: '3K Carbon Pole Shaft · Non-Slip Grip · 8mm Cold-Forged 316 Hook Head (4.5–25kg)',
    descZh: '4.5–25 kg 中大型鱼统一采用 316 不锈钢海事提鱼钩杆利落提上甲板/岸台；超过 25 kg 超巨物自动升级为钛金碳纤三叉起鱼器。',
    descEn: 'Uses the forged 316 stainless marine hook pole on 4.5–25 kg catches for crisp boatside/shore hoists, escalating to the Ti-gold trident above 25 kg.'
  },
  {
    id: 'net',
    icon: '🕸️',
    shortZh: '深兜护鱼抄网',
    shortEn: 'Safe Deep Net',
    subZh: '<40kg 全程硅胶无伤护鳞入塘',
    subEn: 'Gentle scale-safe silicone net up to 40kg',
    zh: '水滴硅胶深兜护鱼抄网优先',
    en: 'Silicone Cradle Net Priority',
    specZh: '深枪灰阳极铝水滴网圈 · 清透蜂窝软硅胶护鳞深网兜 · 3K 碳纤柄（<40kg 无伤抄鱼）',
    specEn: 'Gunmetal Anodized Teardrop Hoop · Clear Hex Silicone Mesh Cradle (<40kg Non-Lethal)',
    descZh: '40 kg 以下大鱼全程使用清透蜂窝软硅胶深兜抄网起鱼，温和不伤鱼鳞黏液，最适合放进自家庭院鱼塘长期观赏留养的名贵锦鲤与大鱼。',
    descEn: 'Uses the clear hexagonal fish-safe silicone cradle net up to 40 kg—ideal when keeping prized koi and trophies unharmed for your courtyard pond.'
  }
];

function ensureArmoryStyles() {
  if (typeof document === 'undefined' || document.getElementById('fida-armory-styles')) return;
  const st = document.createElement('style');
  st.id = 'fida-armory-styles';
  st.textContent = `
    #ui .modal > #armory.paper.arm-paper {
      width: min(1040px, calc(100vw - 24px)) !important;
      max-width: 1040px;
      height: min(850px, calc(100dvh - 24px));
      max-height: calc(100dvh - 24px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      padding: 13px 15px 12px;
      position: relative;
      box-sizing: border-box;
    }
    #ui .modal > #armory.arm-paper > .x {
      position: absolute;
      top: 9px;
      right: 11px;
      float: none;
      margin: 0;
      width: 40px;
      height: 40px;
      min-width: 40px;
      min-height: 40px;
      display: grid;
      place-items: center;
      z-index: 9;
      border-radius: 50%;
      line-height: 1;
    }

    .arm-root {
      font-family: var(--sl-ui-font, var(--serif));
      color: var(--sl-ink, #1d3a50);
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      gap: 8px;
    }

    /* Compact Top Brand & Wallet Header */
    .arm-head {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      flex-wrap: wrap;
      min-width: 0;
      padding: 0 46px 7px 2px;
      border-bottom: 1px solid rgba(18, 40, 62, 0.08);
    }
    .arm-wf-ctxbar {
      flex: 0 0 auto;
      padding: 0 46px 8px 2px;
    }
    .arm-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 8px 10px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .arm-title-wrap h2 {
      margin: 0;
      font-family: var(--brush);
      font-size: 20px;
      font-weight: 400;
      line-height: 1.32;
      letter-spacing: 0.02em;
      color: var(--sl-ink, #1d3a50);
      white-space: nowrap;
    }
    .arm-spot-meta {
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.36;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-head-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
      padding-right: 42px;
    }
    .arm-tour-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(47, 111, 174, 0.22);
      background: var(--sl-paper-2, #f4f8fd);
      color: var(--sl-accent, #2f6fae);
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 12px;
      font-weight: 650;
      cursor: pointer;
      white-space: nowrap;
      transition: background .16s ease, transform .18s ease;
    }
    .arm-tour-btn:hover {
      background: #ffffff;
      transform: translateY(-1px);
    }
    .arm-search-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 36px 3px 10px;
      border-radius: 999px;
      background: #ffffff;
      border: 1px solid rgba(18, 40, 62, 0.12);
      min-width: 168px;
      max-width: 280px;
      min-height: 32px;
      flex: 1 1 220px;
    }
    .arm-search-in {
      border: 0;
      outline: none;
      background: transparent;
      width: 100%;
      min-height: 32px;
      height: 32px;
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 13px;
      color: var(--sl-ink, #1d3a50);
    }
    .arm-search-in::-webkit-search-cancel-button {
      -webkit-appearance: none;
      appearance: none;
      display: none;
    }
    .arm-search-clear {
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
    .arm-search-clear[hidden] { display: none !important; }
    .arm-search-clear:hover { background: #e3f0fb; color: var(--sl-ink, #1d3a50); }
    .arm-gear-card.arm-search-hit {
      box-shadow: 0 0 0 2px var(--sl-accent-fill, #8cbde8), 0 10px 22px -12px rgba(29,58,80,.22);
    }
    /* v3 2-Pane Master-Detail Atelier Split (Desktop & Landscape >= 860px) */
    .arm-atelier-chrome {
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .arm-atelier-split {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(310px, 376px);
      gap: 14px;
      align-items: stretch;
      overflow: hidden;
    }
    .arm-catalog-pane {
      min-height: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      overflow: hidden;
    }
    .arm-catalog-toolbar {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .arm-catalog-toolbar .arm-cats-slot {
      flex: 1 1 auto;
      min-width: 0;
    }
    .arm-inspector-pane {
      min-height: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .arm-inspector-pane .arm-preview-stage {
      grid-template-columns: 1fr;
      gap: 8px;
      padding: 10px 11px;
      height: auto;
    }
    .arm-inspector-pane .arm-preview-canvas-wrap {
      max-height: 184px;
    }
    .arm-inspector-pane .arm-preview-info {
      gap: 6px;
    }
    .arm-colorway-swatches { min-width: 0; }
    .arm-colorway-swatches .arm-cw-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      overflow: visible;
      padding-bottom: 4px;
    }
    .arm-colorway-swatches .arm-cw-swatch {
      flex: 0 0 auto;
      padding: 4px 10px;
      min-height: 26px;
      min-width: 26px;
      box-sizing: border-box;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
      cursor: pointer;
      border: 1px solid rgba(18,40,62,0.15);
      background: #fff;
      color: #1d3a50;
      white-space: nowrap;
    }
    .arm-colorway-swatches .arm-cw-swatch.on {
      border-color: #2f6fae;
      background: #e6f0fa;
      color: #2f6fae;
    }
    .arm-colorway-swatches .arm-cw-swatch.gold {
      background: linear-gradient(180deg, #fff6d6, #f3d48a);
      border-color: #c49644;
    }
    .arm-colorway-swatches .arm-cw-swatch.jade {
      background: linear-gradient(180deg, #e8fff4, #9ee8c4);
      border-color: #2a8f68;
    }
    @media (max-width: 859px), (max-height: 460px) {
      .arm-head-right { padding-right: 38px; }
      .arm-atelier-split {
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        gap: 10px;
      }
      .arm-catalog-pane {
        overflow: visible;
        flex: 0 0 auto;
      }
      .arm-catalog-pane .arm-scroll {
        overflow: visible;
        flex: 0 0 auto;
      }
      .arm-inspector-pane {
        order: -1;
        overflow: visible;
        flex: 0 0 auto;
      }
      .arm-catalog-toolbar {
        flex-wrap: wrap;
      }
      .arm-search-wrap {
        max-width: 100%;
        flex: 1 1 160px;
      }
    }
    @media (max-height: 500px) {
      #ui .modal > #armory.paper.arm-paper {
        padding: 6px 10px 8px;
        height: calc(100dvh - 10px);
        max-height: calc(100dvh - 10px);
      }
      .arm-head { padding: 0 38px 3px 2px; }
      .arm-title-wrap h2 { font-size: 18px; }
      .arm-wf-ctxbar { padding: 0 38px 3px 2px; }
      .arm-banner-slot { display: none; }
      .arm-atelier-chrome { gap: 4px; }
      .arm-atelier-split, .arm-catalog-pane, .arm-scroll {
        min-height: 55dvh;
      }
      .arm-root { gap: 4px; }
    }
    @media (max-height: 640px) {
      #ui .modal > #armory.paper.arm-paper { padding: 8px 12px 8px; }
      .arm-title-wrap h2 { font-size: 19px; }
      .arm-atelier-split { min-height: 55dvh; }
    }
    .arm-head-right .sl-accent-picker {
      padding: 4px 8px;
      gap: 6px;
    }
    .arm-head-right .sl-accent-auto {
      min-height: 26px;
      min-width: 26px;
      padding: 4px 10px;
      box-sizing: border-box;
    }
    .arm-head-right .sl-accent-dot {
      width: 15px;
      height: 15px;
    }
    .arm-wallet {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 11px;
      border-radius: 999px;
      background: var(--apricot-soft, #fdf0e2);
      border: 1px solid rgba(154, 87, 24, 0.18);
      color: var(--apricot-deep, #9a5718);
      font-weight: 650;
      font-size: 12.5px;
      line-height: 1.35;
      white-space: nowrap;
    }
    .arm-wallet b {
      font-family: 'Inter', var(--serif);
      font-variant-numeric: tabular-nums;
      font-size: 13.5px;
      line-height: 1.35;
      color: var(--apricot-deep, #9a5718);
    }

    /* Unified Outer Vertical Scroll Container */
    .arm-scroll {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 2px 2px 16px;
    }

    /* Sleek Top Dual Bar: Method Capsules + [我的钓箱 | 渔具商店] */
    .arm-top-capsules {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
      padding: 5px 7px;
      border-radius: 15px;
      background: var(--sl-paper-2, #f6f9fd);
      border: 1px solid rgba(18, 40, 62, 0.08);
    }
    .arm-methods-group {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .arm-methods-lbl {
      font-size: 12px;
      font-weight: 650;
      line-height: 1.35;
      color: var(--sl-ink-3, #6b92b8);
      padding: 0 2px 0 4px;
      white-space: nowrap;
      flex: 0 0 auto;
    }
    .arm-method-pills {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--sl-wash, #e6f0fa);
      border: 1px solid rgba(18, 40, 62, 0.06);
      overflow-x: auto;
      touch-action: pan-x;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      min-width: 0;
      max-width: 100%;
    }
    .arm-method-pills::-webkit-scrollbar {
      display: none;
    }
    .arm-mpill {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 5px 11px;
      min-height: 31px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--sl-ink-2, #3d6487);
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.35;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, box-shadow .2s ease, transform .22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-mpill:hover:not(.on) {
      background: rgba(255, 255, 255, 0.65);
      color: var(--sl-ink, #1d3a50);
    }
    .arm-mpill.on {
      background: #ffffff;
      color: var(--sl-accent, #2f6fae);
      font-weight: 700;
      box-shadow: 0 2px 8px -2px rgba(20, 42, 64, 0.16), 0 0 0 1px rgba(183, 217, 244, 0.68);
    }
    .arm-mpill-live {
      font-size: 11.5px;
      line-height: 1.32;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--mint-soft, #e2f4ed);
      color: var(--mint-deep, #24806a);
      font-weight: 700;
      white-space: nowrap;
    }

    .arm-mode-capsule {
      flex: 0 0 auto;
      display: inline-grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--sl-wash, #e6f0fa);
      border: 1px solid rgba(18, 40, 62, 0.06);
      min-width: 0;
    }
    .arm-maintab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 5px 13px;
      min-height: 31px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--sl-ink-2, #3d6487);
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.35;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, box-shadow .2s ease, transform .22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-maintab:hover:not(.on) {
      background: rgba(255, 255, 255, 0.65);
    }
    .arm-maintab.on {
      background: #ffffff;
      color: var(--sl-accent, #2f6fae);
      font-weight: 700;
      box-shadow: 0 2px 8px -2px rgba(20, 42, 64, 0.16), 0 0 0 1px rgba(183, 217, 244, 0.68);
    }
    .arm-maintab.on.shop-on {
      color: var(--mint-deep, #1c705b);
      box-shadow: 0 2px 8px -2px rgba(20, 64, 52, 0.16), 0 0 0 1px rgba(154, 216, 196, 0.72);
    }

    /* Compact "一线到底" Interactive Rig Breadcrumb Bar */
    .arm-rig-panel {
      padding: 8px 10px;
      border-radius: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #f6f9fd 100%);
      border: 1px solid rgba(18, 40, 62, 0.08);
      box-shadow: 0 6px 18px -12px rgba(20, 44, 68, 0.12);
      min-width: 0;
    }
    .arm-rig-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px 10px;
      flex-wrap: wrap;
      margin-bottom: 5px;
      min-width: 0;
    }
    .arm-rig-heading {
      display: flex;
      align-items: center;
      gap: 6px 8px;
      flex-wrap: nowrap;
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.35;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      white-space: nowrap;
    }
    .arm-rig-hint {
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1.35;
      color: var(--sl-ink-3, #6b92b8);
      white-space: nowrap;
    }
    .arm-health-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.25;
      border: 1px solid transparent;
      min-width: 0;
      max-width: 100%;
      overflow-wrap: anywhere;
      transition: transform .22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-health-pill.clickable {
      cursor: pointer;
    }
    .arm-health-pill.clickable:hover {
      transform: translateY(-1px);
    }
    .arm-health-pill.ok {
      background: var(--ok-soft, #e1f3e7);
      color: var(--ok, #2c7f50);
      border-color: rgba(44, 127, 80, 0.22);
    }
    .arm-health-pill.warn {
      background: var(--warn-soft, #fbf0d6);
      color: var(--warn, #9d6512);
      border-color: rgba(157, 101, 18, 0.28);
    }
    .arm-health-pill.bad {
      background: var(--bad-soft, #fbe5e8);
      color: var(--bad, #b83c52);
      border-color: rgba(184, 60, 82, 0.28);
    }
    .arm-rig-chain {
      display: flex;
      align-items: stretch;
      gap: 6px;
      overflow-x: auto;
      touch-action: pan-x;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding: 2px 1px;
      min-width: 0;
    }
    .arm-rig-chain::-webkit-scrollbar {
      display: none;
    }
    .arm-rig-card {
      flex: 1 0 118px;
      min-width: 118px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
      text-align: left;
      padding: 7px 9px;
      border-radius: 12px;
      border: 1px solid rgba(18, 40, 62, 0.08);
      cursor: pointer;
      position: relative;
      transition: transform .22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .18s ease, border-color .18s ease;
    }
    .arm-rig-card:hover {
      transform: translateY(-1.5px);
      box-shadow: 0 6px 14px -8px rgba(20, 44, 68, 0.2);
    }
    .arm-rig-card.sky {
      background: var(--sky-soft, #e3f0f9);
      --rc-deep: var(--sky-deep, #2f6f9f);
    }
    .arm-rig-card.mint {
      background: var(--mint-soft, #e2f4ed);
      --rc-deep: var(--mint-deep, #24806a);
    }
    .arm-rig-card.apricot {
      background: var(--apricot-soft, #fdf0e2);
      --rc-deep: var(--apricot-deep, #9a5718);
    }
    .arm-rig-card.iris {
      background: var(--iris-soft, #eeebfb);
      --rc-deep: var(--iris-deep, #5a49b5);
    }
    .arm-rig-card.blossom {
      background: var(--blossom-soft, #fcebec);
      --rc-deep: var(--blossom-deep, #a53a6e);
    }
    .arm-rig-card.active {
      border-color: var(--rc-deep);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--rc-deep) 20%, transparent), 0 6px 14px -8px rgba(20, 44, 68, 0.22);
    }
    .arm-rc-step {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.35;
      color: var(--rc-deep);
    }
    .arm-rc-step > span:first-child {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .arm-rc-edit {
      font-size: 11.5px;
      font-weight: 700;
      line-height: 1.32;
      opacity: .76;
      white-space: nowrap;
      flex: 0 0 auto;
    }
    .arm-rc-main {
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.36;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }
    .arm-rc-sub {
      font-size: 11.5px;
      line-height: 1.35;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }

    /* Pure Unobstructed #E8ECF0 / #2B313A Industrial Studio Hero Showcase */
    .arm-preview-stage {
      display: grid;
      grid-template-columns: minmax(280px, 1.12fr) minmax(260px, 0.88fr);
      gap: 16px;
      align-items: stretch;
      padding: 11px 13px;
      border-radius: 18px;
      background: linear-gradient(180deg, #ffffff 0%, #f7fafd 100%);
      border: 1px solid rgba(18, 40, 62, 0.08);
      box-shadow: 0 8px 22px -14px rgba(20, 44, 68, 0.14);
      min-width: 0;
    }
    .arm-preview-canvas-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 10;
      max-height: 285px;
      max-width: min(100%, calc(285px * 1.6));
      justify-self: center;
      align-self: center;
      border-radius: 14px;
      overflow: hidden;
      isolation: isolate;
      background: linear-gradient(180deg, #edf1f5 0%, #e4e9ee 100%);
      border: 1px solid rgba(18, 40, 62, 0.08);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72);
      transition: background 220ms ease, border-color 220ms ease;
    }
    .arm-preview-canvas-wrap[data-studio-tone="slate"][data-preview-view="still"] {
      background: #2b313a;
      border-color: rgba(18, 40, 62, 0.22);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09);
    }
    .arm-preview-canvas-wrap[data-preview-view="3d"] {
      background: linear-gradient(180deg, #f2f6fa 0%, #e5ebf2 100%);
      border-color: rgba(18, 40, 62, 0.08);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.76);
    }
    .arm-stage-viewport {
      position: absolute;
      inset: 0;
    }
    .arm-preview-still,
    .arm-preview-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 1;
      transform: scale(1);
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
      z-index: 1;
    }
    .arm-preview-canvas-wrap[data-preview-view="still"] .arm-preview-canvas,
    .arm-preview-canvas-wrap[data-preview-view="still"] .arm-preview-canvas:active {
      opacity: 0;
      transform: scale(0.985);
      pointer-events: none;
      cursor: default;
    }
    .arm-preview-canvas-wrap[data-preview-view="3d"] .arm-preview-still {
      opacity: 0;
      transform: scale(1.015);
      pointer-events: none;
    }
    .arm-preview-still {
      display: block;
    }
    .arm-preview-still-prev,
    .arm-preview-still-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .arm-preview-still-prev {
      z-index: 0;
      opacity: 0;
      pointer-events: none;
    }
    .arm-preview-still-prev.is-visible {
      opacity: 1;
    }
    .arm-preview-still-img {
      z-index: 1;
      opacity: 1;
      transform: scale(1);
    }
    @keyframes armHeroCrossfade {
      from {
        opacity: 0;
        transform: scale(1.035);
      }
      to {
        opacity: 1;
        transform: scale(1);
      }
    }
    .arm-preview-still-img.is-entering {
      animation: armHeroCrossfade 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .arm-cute-loader {
      position: absolute;
      inset: 0;
      z-index: 4;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 12px 16px;
      background:
        radial-gradient(circle at 22% 18%, rgba(255, 236, 206, .42), rgba(255, 236, 206, 0) 44%),
        radial-gradient(circle at 82% 78%, rgba(182, 224, 246, .38), rgba(182, 224, 246, 0) 48%),
        linear-gradient(180deg, rgba(252, 249, 242, .96) 0%, rgba(241, 247, 252, .95) 100%);
      border-radius: inherit;
      box-shadow: inset 0 0 0 1px rgba(196, 178, 146, .34);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity .22s ease, visibility 0s linear .22s;
    }
    .arm-cute-loader.is-active {
      opacity: 1;
      visibility: visible;
      pointer-events: none;
      transition: opacity .18s ease, visibility 0s;
    }
    .arm-cute-loader-stage {
      position: relative;
      width: min(296px, 90%);
      height: 68px;
      pointer-events: none;
    }
    .arm-cute-stream {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: 6px;
      height: 15px;
      border-radius: 999px;
      background: rgba(195, 223, 242, .45);
      box-shadow: inset 0 0 0 1px rgba(132, 179, 214, .34);
      overflow: hidden;
    }
    .arm-cute-stream-fill {
      display: block;
      height: 100%;
      width: 15%;
      border-radius: inherit;
      background: linear-gradient(90deg, #74bce6 0%, #6fd0b8 56%, #f0c27b 100%);
      position: relative;
      overflow: hidden;
      will-change: width;
    }
    .arm-cute-stream-waves {
      position: absolute;
      left: 0;
      top: 0;
      width: 200%;
      height: 100%;
      opacity: .55;
      background-image: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0px, rgba(255,255,255,.52) 14px, rgba(255,255,255,0) 28px);
      animation: arm-cute-wave-flow 1.35s linear infinite;
    }
    @keyframes arm-cute-wave-flow {
      0% { transform: translate3d(-50%, 0, 0); }
      100% { transform: translate3d(0%, 0, 0); }
    }
    .arm-cute-loader-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .arm-cute-loader-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: min(292px, 90%);
      font-size: 12px;
      color: var(--sl-ink, #1d3a50);
      pointer-events: none;
    }
    .arm-cute-loader-copy {
      font-weight: 650;
      color: #2c4c66;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .arm-cute-loader-pct {
      flex: none;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(253, 239, 220, .92);
      border: 1px solid rgba(214, 168, 108, .45);
      color: #9a5718;
      font-size: 11.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    /* Compact Single Corner Status Pill on Studio Frame (96%+ Clear Photo) */
    .arm-visual-pill {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 3;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.35;
      white-space: nowrap;
      pointer-events: none;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }
    .arm-visual-pill:empty {
      display: none;
    }
    .arm-visual-pill.jade {
      background: rgba(226, 245, 236, 0.92);
      color: #145e49;
      border: 1px solid rgba(25, 110, 88, 0.22);
      box-shadow: 0 4px 10px -6px rgba(14, 58, 44, 0.24);
    }
    .arm-visual-pill.locked {
      background: rgba(253, 242, 228, 0.92);
      color: #8c4d19;
      border: 1px solid rgba(154, 87, 24, 0.22);
      box-shadow: 0 4px 10px -6px rgba(96, 52, 12, 0.22);
    }
    .arm-gear-visual .arm-visual-pill {
      top: 8px;
      right: 8px;
      padding: 2px 8px;
      font-size: 11.5px;
    }

    /* Right-Hand Hero Showcase Info & Telemetry */
    .arm-preview-info {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    @keyframes armInfoIn {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .arm-preview-info.is-gliding {
      animation: armInfoIn 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .arm-preview-toprow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .arm-preview-kicker {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.35;
      color: var(--sl-accent, #2f6fae);
      background: var(--sl-accent-soft, #e3f0fb);
      padding: 3px 10px;
      border-radius: 999px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .arm-preview-mode-toggle {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--sl-wash, #e6f0fa);
      border: 1px solid rgba(18, 40, 62, 0.08);
      flex: 0 0 auto;
    }
    .arm-preview-mode {
      border: 0;
      border-radius: 999px;
      min-height: 29px;
      padding: 3px 10px;
      background: transparent;
      color: var(--sl-ink-2, #3d6487);
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.35;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, box-shadow .18s ease, transform .2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-preview-mode:hover:not(.on) {
      color: var(--sl-ink, #1d3a50);
      background: rgba(255, 255, 255, 0.58);
    }
    .arm-preview-mode.on {
      background: #ffffff;
      color: var(--sl-ink, #1d3a50);
      box-shadow: 0 2px 8px -2px rgba(20, 42, 64, 0.16), 0 0 0 1px rgba(163, 183, 205, 0.35);
    }
    .arm-preview-head {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .arm-preview-head h3 {
      margin: 0;
      font-family: var(--brush);
      font-size: clamp(19px, 2vw, 24px);
      font-weight: 400;
      line-height: 1.34;
      letter-spacing: 0.02em;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-preview-sub {
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.42;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      flex: 0 0 auto;
      max-height: calc(1.42em * 2 + 1px);
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .arm-preview-callouts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
      min-width: 0;
    }
    .arm-preview-callouts:empty {
      display: none;
    }
    .arm-preview-callout {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding: 7px 10px;
      border-radius: 12px;
      background: #f6f9fc;
      border: 1px solid rgba(18, 40, 62, 0.07);
    }
    .arm-preview-callout b {
      font-size: 11.5px;
      font-weight: 650;
      line-height: 1.34;
      color: var(--sl-ink-3, #5f82a3);
      min-width: 0;
    }
    .arm-preview-callout span {
      font-size: 12px;
      font-weight: 600;
      line-height: 1.38;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      font-variant-numeric: tabular-nums;
    }
    .arm-preview-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: auto;
      padding-top: 6px;
      border-top: 1px solid rgba(18, 40, 62, 0.07);
      min-width: 0;
    }
    .arm-preview-price {
      font-family: 'Inter', var(--serif);
      font-variant-numeric: tabular-nums;
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.36;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-preview-actions .btn {
      min-height: 34px;
      padding: 6px 15px;
      border-radius: 999px;
      font-size: 13px;
      line-height: 1.35;
      white-space: nowrap;
      flex: 0 0 auto;
    }
    .arm-preview-canvas {
      cursor: grab;
      display: block;
    }
    .arm-preview-canvas:active {
      cursor: grabbing;
    }

    /* Horizontally Scrollable Category Filter Pills */
    .arm-cats {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 6px;
      overflow-x: auto;
      touch-action: pan-x;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding: 2px 1px 7px;
      border-bottom: 1px solid rgba(18, 40, 62, 0.07);
      min-width: 0;
    }
    .arm-cats::-webkit-scrollbar {
      display: none;
    }
    .arm-cat {
      flex: 0 0 auto;
      padding: 5px 13px;
      min-height: 31px;
      border-radius: 999px;
      border: 1px solid rgba(18, 40, 62, 0.09);
      background: #ffffff;
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.35;
      color: var(--sl-ink-2, #3d6487);
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, border-color .18s ease, transform .2s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-cat:hover:not(.on) {
      background: var(--sl-accent-soft, #e3f0fb);
      border-color: var(--sl-accent-pastel, #b7d9f4);
      color: var(--sl-accent, #2f6fae);
    }
    .arm-cat.on {
      background: var(--sl-accent, #2f6fae);
      color: #ffffff;
      border-color: var(--sl-accent, #2f6fae);
      font-weight: 700;
      box-shadow: 0 3px 10px -3px var(--sl-glow, rgba(64, 156, 245, 0.36));
    }

    /* Sections & Uniform 16:10 Studio Gear Card Grid */
    .arm-sections {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .arm-sec {
      margin: 4px 0 2px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px 10px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .arm-sec h3 {
      margin: 0;
      font-size: 15.5px;
      font-weight: 700;
      line-height: 1.36;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-sec small {
      font-size: 12px;
      font-weight: 500;
      line-height: 1.4;
      color: var(--sl-ink-3, #6b92b8);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-sections .sec {
      margin: 2px 0 0;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.4;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-jump {
      border: 0;
      border-radius: 999px;
      background: var(--sl-accent-soft, #e3f0fb);
      color: var(--sl-accent, #2f6fae);
      font-family: var(--sl-ui-font, var(--serif));
      font-size: 12px;
      font-weight: 650;
      line-height: 1.35;
      white-space: nowrap;
      cursor: pointer;
      padding: 5px 12px;
      min-height: 26px;
      min-width: 26px;
      box-sizing: border-box;
      transition: transform .2s cubic-bezier(0.22, 1, 0.36, 1), background-color .18s ease;
    }
    .arm-jump:hover {
      transform: translateX(2px);
      background: var(--sl-accent-pastel, #b7d9f4);
    }

    .arm-card-grid,
    .arm-grid,
    .arm-wide-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(216px, 1fr));
      gap: 12px;
      align-items: stretch;
      min-width: 0;
    }

    @keyframes armCardIn {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    .arm-gear-card {
      min-height: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 10px;
      border-radius: 16px;
      background: #ffffff;
      border: 1px solid rgba(18, 40, 62, 0.08);
      box-shadow: 0 6px 18px -12px rgba(20, 44, 68, 0.16);
      cursor: pointer;
      overflow: hidden;
      transition: transform .22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .18s ease, border-color .18s ease, background-color .18s ease;
    }
    .arm-gear-card.is-entering {
      animation: armCardIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
      animation-delay: calc(min(var(--card-i, 0), 10) * 18ms);
    }
    .arm-gear-card:hover {
      transform: translateY(-2.5px);
      box-shadow: 0 12px 26px -14px rgba(20, 44, 68, 0.24);
      border-color: rgba(47, 111, 174, 0.24);
    }
    .arm-gear-card.on {
      background: linear-gradient(180deg, #ffffff 0%, #f5fbf8 100%);
      border-color: rgba(25, 110, 88, 0.28);
    }
    .arm-gear-card.is-selected {
      border-color: var(--sl-accent, #2f6fae);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--sl-accent, #2f6fae) 22%, transparent), 0 12px 26px -14px rgba(20, 44, 68, 0.24);
    }

    .arm-gear-visual {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 10;
      flex: 0 0 auto;
      border-radius: 11px;
      overflow: hidden;
      background: linear-gradient(180deg, #edf1f5 0%, #e4e9ee 100%);
      border: 1px solid rgba(18, 40, 62, 0.08);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.68);
    }
    .arm-gear-visual[data-studio-tone="slate"] {
      background: #2b313a;
      border-color: rgba(18, 40, 62, 0.2);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }
    .arm-gear-art {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transform: scale(1);
      transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .arm-gear-card:hover .arm-gear-art {
      transform: scale(1.025);
    }

    .arm-gear-body {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-width: 0;
      gap: 6px;
    }
    .arm-gear-title {
      font-size: 14.5px;
      font-weight: 650;
      line-height: 1.36;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
      flex: 0 0 auto;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .arm-gear-summary {
      font-size: 12px;
      font-weight: 500;
      line-height: 1.42;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      flex: 0 0 auto;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      min-height: calc(1.42em * 2);
      max-height: calc(1.42em * 2 + 1px);
    }
    .arm-gear-tags {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 0 0 auto;
    }
    .arm-spec-chip,
    .arm-pill-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      background: #f2f7fc;
      border: 1px solid rgba(18, 40, 62, 0.07);
      color: var(--sl-ink-2, #3d6487);
      font-family: 'Inter', var(--serif);
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1.35;
      font-variant-numeric: tabular-nums;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .arm-spec-chip b {
      font-weight: 600;
      color: var(--sl-ink-3, #6688a8);
      line-height: 1.35;
    }
    .arm-pill-tag {
      background: var(--mint-soft, #e2f4ed);
      color: var(--mint-deep, #1c705b);
      border-color: rgba(28, 112, 91, 0.16);
    }
    .arm-pill-tag.warn {
      background: var(--bad-soft, #fbe5e8);
      color: var(--bad, #b83c52);
      border-color: rgba(184, 60, 82, 0.18);
    }
    .arm-root .fskin {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px 7px;
      border-radius: 999px;
      background: #f2f7fc;
      border: 1px solid rgba(18, 40, 62, 0.08);
      height: 20px;
      box-sizing: border-box;
    }
    .arm-root .fskin i {
      display: block;
      width: 4px;
      height: 10px;
      border-radius: 1.5px;
    }

    .arm-gear-footbar {
      margin-top: auto;
      padding-top: 6px;
      border-top: 1px solid rgba(18, 40, 62, 0.06);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .arm-gear-footbar .price {
      font-family: 'Inter', var(--serif);
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      font-weight: 650;
      line-height: 1.35;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .arm-gear-footbar .btn {
      min-height: 31px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      line-height: 1.35;
      white-space: nowrap;
      flex: 0 0 auto;
    }

    /* Auxiliary Banners & Length Bars */
    .arm-len-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 4px;
      border-radius: 14px;
      background: var(--sl-wash, #e6f0fa);
      width: fit-content;
      max-width: 100%;
    }
    .arm-len-bar button {
      border: 0;
      border-radius: 999px;
      padding: 5px 13px;
      min-height: 31px;
      background: transparent;
      color: var(--sl-ink-2, #3d6487);
      font-family: 'Inter', var(--serif);
      font-size: 12.5px;
      font-weight: 650;
      line-height: 1.35;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, box-shadow .18s ease;
    }
    .arm-len-bar button.on {
      background: #ffffff;
      color: var(--sl-accent, #2f6fae);
      box-shadow: 0 2px 8px -2px rgba(20, 42, 64, 0.16);
    }
    .arm-supply-bar {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      flex-wrap: wrap;
      padding: 11px 14px;
      border-radius: 15px;
      background: linear-gradient(180deg, #ffffff 0%, #f6f9fd 100%);
      border: 1px solid rgba(18, 40, 62, 0.08);
      min-width: 0;
    }
    .arm-supply-copy {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1 1 220px;
    }
    .arm-supply-copy b {
      font-size: 14px;
      font-weight: 650;
      line-height: 1.36;
      color: var(--sl-ink, #1d3a50);
    }
    .arm-supply-copy span {
      font-size: 12px;
      line-height: 1.4;
      color: var(--sl-ink-2, #3d6487);
      overflow-wrap: anywhere;
    }
    .arm-supply-acts {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }

    /* Crystal Sky-Blue Water Column Float Tuning Bench */
    .arm-tune-card {
      padding: 12px 14px;
      border-radius: 16px;
      background: linear-gradient(180deg, #f4faff 0%, #eaf5fe 100%);
      border: 1px solid #c9e3f8;
      box-shadow: 0 8px 22px -14px rgba(47, 111, 174, 0.18);
      min-width: 0;
    }
    .arm-tune-presets {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 8px;
      margin-bottom: 10px;
      min-width: 0;
    }
    .arm-preset-pill {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;
      padding: 8px 11px;
      border-radius: 12px;
      border: 1px solid #cbe2f6;
      background: rgba(255, 255, 255, 0.9);
      color: var(--sl-ink, #1d3a50);
      cursor: pointer;
      text-align: left;
      min-width: 0;
      transition: transform .22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .18s ease, border-color .18s ease;
    }
    .arm-preset-pill:hover {
      transform: translateY(-1.5px);
      background: #ffffff;
      border-color: #8cc4f0;
    }
    .arm-preset-pill.on {
      background: #ffffff;
      border-color: #3a89c9;
      box-shadow: 0 0 0 2px rgba(58, 137, 201, 0.18);
    }
    .arm-preset-pill b {
      font-size: 13px;
      line-height: 1.35;
      color: #1e5b94;
      min-width: 0;
    }
    .arm-preset-pill span {
      font-size: 11.5px;
      line-height: 1.38;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .arm-tune-wrap {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .arm-tune-svg {
      border-radius: 13px;
      overflow: hidden;
      border: 1px solid #b6daf6;
      background: #e8f5ff;
      max-width: 100%;
    }
    .arm-tune-svg svg {
      display: block;
      width: 100%;
      max-width: 256px;
      height: auto;
    }
    .arm-tune-controls {
      flex: 1 1 230px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .arm-slider-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px 10px;
      flex-wrap: wrap;
      font-size: 12.5px;
      line-height: 1.36;
      color: var(--sl-ink, #1d3a50);
      min-width: 0;
    }
    .arm-slider-row input[type=range] {
      flex: 1 1 140px;
      min-width: 110px;
      max-width: 220px;
    }
    .arm-stepper {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
      font-family: 'Inter', var(--serif);
      font-variant-numeric: tabular-nums;
      line-height: 1.35;
    }
    .arm-stepper b {
      min-width: 3.2em;
      text-align: center;
      line-height: 1.35;
    }
    .arm-tune-badge {
      padding: 8px 11px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.86);
      border: 1px solid #cde3f6;
      font-size: 12px;
      line-height: 1.42;
      color: var(--sl-ink-2, #3d6487);
      min-width: 0;
      overflow-wrap: anywhere;
    }

    /* Short Desktop Viewport (e.g. 1280x600) */
    @media (max-height: 680px) and (min-width: 641px) {
      #ui .modal > #armory.paper.arm-paper {
        height: calc(100dvh - 16px);
        max-height: calc(100dvh - 16px);
        padding: 9px 14px 9px;
      }
      .arm-rig-hint,
      .arm-rc-sub {
        display: none;
      }
      .arm-rig-panel {
        padding: 6px 9px;
      }
      .arm-rig-card {
        padding: 5px 8px;
      }
      .arm-preview-stage {
        grid-template-columns: minmax(240px, 320px) minmax(260px, 1fr);
        gap: 14px;
        padding: 9px 12px;
      }
      .arm-preview-canvas-wrap {
        max-height: 200px;
        max-width: 320px;
      }
    }

    /* ALL Short Landscape Viewports (e.g. 667x375, 844x390 — NO min-width exclusion!) */
    @media (max-height: 520px) {
      #ui .modal > #armory.paper.arm-paper {
        width: calc(100vw - 14px) !important;
        max-width: 1040px;
        height: calc(100dvh - 10px);
        max-height: calc(100dvh - 10px);
        padding: 8px 12px 8px;
        border-radius: 18px;
      }
      #ui .modal > #armory.arm-paper > .x {
        top: 6px;
        right: 8px;
        width: 40px;
        height: 40px;
        min-width: 40px;
        min-height: 40px;
      }
      .arm-root {
        gap: 6px;
      }
      .arm-head {
        padding: 0 48px 5px 2px;
        min-height: 36px;
      }
      .arm-title-wrap h2 {
        font-size: 20px;
      }
      .arm-head-right .sl-accent-picker,
      .arm-methods-lbl,
      .arm-rig-hint,
      .arm-rc-sub {
        display: none;
      }
      .arm-scroll {
        gap: 8px;
        padding-bottom: 12px;
      }
      .arm-rig-panel {
        padding: 6px 8px;
      }
      .arm-rig-top {
        margin-bottom: 4px;
      }
      .arm-rig-card {
        padding: 5px 8px;
      }
      .arm-preview-stage {
        grid-template-columns: minmax(188px, 256px) minmax(0, 1fr);
        gap: 12px;
        padding: 8px 10px;
      }
      .arm-preview-canvas-wrap {
        max-height: 160px;
        max-width: 256px;
      }
      .arm-preview-info {
        gap: 6px;
      }
      .arm-preview-head h3 {
        font-size: 18px;
      }
      .arm-preview-sub {
        -webkit-line-clamp: 1;
        font-size: 11.5px;
      }
      .arm-preview-callout {
        padding: 5px 8px;
      }
      .arm-card-grid,
      .arm-grid,
      .arm-wide-grid {
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
        gap: 10px;
      }
    }

    /* Narrow Portrait Viewports (< 640px, e.g. 360x640, 390x844) */
    @media (max-width: 640px) and (min-height: 521px) {
      #ui .modal > #armory.paper.arm-paper {
        width: 100% !important;
        max-width: 100%;
        height: min(94dvh, calc(100dvh - 10px));
        max-height: min(94dvh, calc(100dvh - 10px));
        align-self: end;
        border-radius: 22px 22px 0 0;
        padding: 11px 11px calc(10px + env(safe-area-inset-bottom, 0px));
      }
      #ui .modal > #armory.arm-paper > .x {
        top: 9px;
        right: 10px;
      }
      .arm-head {
        padding: 0 44px 6px 2px;
      }
      .arm-title-wrap h2 {
        font-size: 21px;
      }
      .arm-spot-meta,
      .arm-head-right .sl-accent-picker,
      .arm-methods-lbl,
      .arm-rig-hint {
        display: none;
      }
      .arm-top-capsules {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
        padding: 6px;
      }
      .arm-mode-capsule {
        width: 100%;
      }
      .arm-methods-group,
      .arm-method-pills {
        width: 100%;
      }
      .arm-preview-stage {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
        padding: 9px 10px;
      }
      .arm-preview-canvas-wrap {
        max-height: 185px;
        max-width: min(100%, calc(185px * 1.6));
      }
      .arm-rc-sub {
        display: none;
      }
      .arm-rig-panel {
        padding: 6px 8px;
      }
      .arm-rig-card {
        padding: 5px 8px;
      }
      .arm-health-pill {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .arm-preview-callout {
        padding: 5px 8px;
      }
      .arm-preview-head h3 {
        font-size: 18.5px;
      }
      .arm-preview-sub {
        -webkit-line-clamp: 1;
        max-height: calc(1.42em + 1px);
      }
      .arm-card-grid,
      .arm-grid,
      .arm-wide-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .arm-gear-card {
        padding: 8px;
        gap: 6px;
      }
      .arm-gear-title {
        font-size: 13.5px;
      }
      .arm-gear-summary {
        font-size: 11.5px;
        min-height: calc(1.42em * 2);
        max-height: calc(1.42em * 2 + 1px);
      }
      .arm-gear-footbar {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
      }
      .arm-gear-footbar .btn {
        width: 100%;
        justify-content: center;
        min-height: 34px;
      }
    }

    @media (max-width: 780px) {
      .arm-head-right .sl-accent-picker,
      .arm-methods-lbl {
        display: none;
      }
    }

    @media (pointer: coarse) {
      #ui .arm-paper button:not(.sl-accent-dot):not(.sl-accent-auto) {
        min-height: 40px;
        min-width: 40px;
      }
    }

    .arm-scroll {
      scrollbar-width: thin;
      scrollbar-color: rgba(123, 153, 182, .42) rgba(227, 237, 247, .6);
    }
    .arm-scroll::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    .arm-scroll::-webkit-scrollbar-track {
      background: rgba(227, 237, 247, .52);
      border-radius: 999px;
    }
    .arm-scroll::-webkit-scrollbar-thumb {
      background: linear-gradient(180deg, rgba(142, 175, 206, .68), rgba(113, 147, 181, .54));
      border-radius: 999px;
      border: 2px solid rgba(255,255,255,.5);
    }
  `;
  document.head.appendChild(st);
}

export function heroStillForItem(itemKeyOrSpec) {
  const raw = gearCoutureCardUrl(itemKeyOrSpec);
  if (!raw) return null;
  try {
    return new URL(String(raw).replace(/^\.\//, '../'), import.meta.url).href;
  } catch (_) {
    return raw;
  }
}

export function openArmory(ui, game, opts = {}, initialCat = '') {
  initSlimUI();
  ensureArmoryStyles();
  lastHeroUrl = '';
  const h = ui.h;
  let tab = 'mine';
  let cat = 'all';
  if (typeof opts === 'string') {
    if (opts === 'shop' || opts === 'mine') {
      tab = opts;
      if (initialCat) cat = initialCat;
    } else {
      cat = opts;
    }
  } else if (opts && typeof opts === 'object') {
    if (opts.tab === 'shop' || opts.tab === 'mine') tab = opts.tab;
    if (opts.cat) cat = opts.cat;
  }

  let targetMode = METHOD_KEYS.includes(game.modeId) ? game.modeId : 'tai';
  cat = normalizeWorkbenchCategory(targetMode, cat);
  let pendingBounceStep = null;
  let pendingBouncePreset = null;

  const zh = () => profile.settings.lang !== 'en';
  const Z = (a, b) => (zh() ? a : b);
  const L = (o, kZh = 'zh', kEn = 'en') => (!o ? '' : zh() ? (o[kZh] ?? o.zh ?? '') : (o[kEn] ?? o.en ?? ''));
  const fmt = (n) => Math.round(n || 0).toLocaleString(zh() ? 'zh-CN' : 'en-US');
  const spName = (id) => (SPECIES[id] ? L(SPECIES[id]) : id);

  const snapshotSig = () => JSON.stringify({
    gear: profile.gear,
    line: profile.line,
    bait: profile.bait,
    liveBait: profile.liveBait,
    lure: profile.lure,
    fly: profile.fly,
    floatSkin: profile.settings.floatSkin,
    floatTune: profile.floatTune,
    reelPref: profile.reelPref,
    seaTopLure: profile.seaTopLure,
    landingGear: profile.settings.landingGear
  });
  const initialSig = snapshotSig();
  let dirtyLive = false;
  const previewStudio = createGearPreviewStudio(game);
  let previewStage = null;
  let previewChrome = null;
  let featuredPreview = null;
  let previewContextSig = '';
  let previewViewMode = 'still';
  let isFirstOpenFlourish = true;
  let koiLoaderState = null;
  const heroActionsByKey = new Map();
  let activeHeroTrigger = null;
  let cardAnimCursor = 0;
  let shouldAnimateCards = true;
  let lastListSig = '';
  let lastRenderedHeroKey = '';
  let sectionsHostRef = null;

  const stopKoiLoader = () => {
    if (!koiLoaderState) return;
    if (koiLoaderState.rafId) cancelAnimationFrame(koiLoaderState.rafId);
    if (koiLoaderState.revealTimer) clearTimeout(koiLoaderState.revealTimer);
    if (koiLoaderState.flourishTimer) clearTimeout(koiLoaderState.flourishTimer);
    if (koiLoaderState.failOpenTimer) clearTimeout(koiLoaderState.failOpenTimer);
    if (koiLoaderState.cleanupImg) koiLoaderState.cleanupImg();
    if (koiLoaderState.el) {
      koiLoaderState.el.classList.remove('is-active');
      koiLoaderState.el.style.opacity = '0';
      koiLoaderState.el.style.pointerEvents = 'none';
      koiLoaderState.el.setAttribute('aria-hidden', 'true');
    }
    koiLoaderState.rafId = 0;
    koiLoaderState.revealTimer = 0;
    koiLoaderState.flourishTimer = 0;
    koiLoaderState.failOpenTimer = 0;
    koiLoaderState.cleanupImg = null;
  };

  const buildCuteKoiLoaderEl = () => {
    const wrap = document.createElement('div');
    wrap.className = 'arm-cute-loader';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = `
      <div class="arm-cute-loader-stage">
        <div class="arm-cute-stream">
          <i class="arm-cute-stream-fill" style="width:15%"><span class="arm-cute-stream-waves"></span></i>
        </div>
        <svg class="arm-cute-loader-svg" viewBox="0 0 320 76" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="armKoiBodyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fffdf8"/>
              <stop offset="52%" stop-color="#ffe8d8"/>
              <stop offset="100%" stop-color="#ffb899"/>
            </linearGradient>
            <linearGradient id="armKoiRodGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#5c3d22"/>
              <stop offset="48%" stop-color="#a8793e"/>
              <stop offset="100%" stop-color="#dfb56c"/>
            </linearGradient>
          </defs>
          <path d="M4 65 C14 58, 28 58, 40 65 Z" fill="rgba(96, 148, 132, .26)"/>
          <path d="M10 61 L25 48" stroke="#4f3520" stroke-width="4.2" stroke-linecap="round"/>
          <path class="arm-koi-rod" d="M24 48.5 Q48 14 82 18" fill="none" stroke="url(#armKoiRodGrad)" stroke-width="2.3" stroke-linecap="round"/>
          <circle class="arm-koi-tip" cx="82" cy="18" r="1.7" fill="#d97724"/>
          <g transform="translate(23, 53)">
            <circle cx="0" cy="1.2" r="4.8" fill="#2c4459" stroke="#d4a259" stroke-width="1.35"/>
            <g class="arm-koi-crank" transform="translate(0, 1.2) rotate(0)">
              <line x1="0" y1="0" x2="5.2" y2="0" stroke="#f8fafc" stroke-width="1.35" stroke-linecap="round"/>
              <circle cx="5.6" cy="0" r="1.4" fill="#e6b35a"/>
            </g>
          </g>
          <path class="arm-koi-line" d="M82 18 Q98 39 108 52" fill="none" stroke="rgba(47, 111, 174, .76)" stroke-width="1.2" stroke-linecap="round"/>
          <g class="arm-koi-float" transform="translate(96, 38) rotate(8)">
            <line x1="0" y1="-4.5" x2="0" y2="3.5" stroke="#d94832" stroke-width="1.1" stroke-linecap="round"/>
            <ellipse cx="0" cy="0.4" rx="1.4" ry="2.5" fill="#fffaf0" stroke="#c53d28" stroke-width=".7"/>
          </g>
          <path class="arm-koi-ripple" d="M16 63 Q 56 59 96 63 T 176 63 T 256 63 T 306 63" fill="none" stroke="rgba(68, 146, 198, .42)" stroke-width="1.3" stroke-linecap="round"/>
          <g class="arm-koi-mover" transform="translate(96, 54)">
            <g class="arm-koi-tilt">
              <g class="arm-koi-tail" transform="translate(-13, 0.4)">
                <path d="M0 0 C-5.5 -4.2, -10 -7.8, -14 -6.4 C-12 -2.2, -12 2.2, -14 6.4 C-10 7.8, -5.5 4.2, 0 0 Z" fill="#f9845b"/>
              </g>
              <path d="M-6 -7 C-1.5 -12, 5.5 -11.5, 8.2 -6.5 C3.5 -5.8, -1.8 -5.6, -6 -7 Z" fill="#f27950"/>
              <path d="M-13.5 0 C-13.5 -7.2, -4.5 -10.4, 5.5 -9.8 C13.2 -9.2, 18.8 -4.8, 19.8 0 C18.8 5.1, 13 9.3, 5 9.6 C-5 10, -13.5 6.8, -13.5 0 Z" fill="url(#armKoiBodyGrad)" stroke="rgba(214, 114, 78, .38)" stroke-width=".75"/>
              <path d="M-3 -8.8 C2.5 -9.6, 9 -8, 11.4 -4 C7.6 -1.6, 2.2 -2, -2.2 -4.8 Z" fill="#ea5f38" opacity=".9"/>
              <path d="M-9.5 1.2 C-6.5 -1.4, -2.5 -0.8, -1.2 2.4 C-4.2 4.2, -7.8 3.6, -9.5 1.2 Z" fill="#f59e42" opacity=".82"/>
              <circle cx="13" cy="-1.8" r="2" fill="#1d3548"/>
              <circle cx="13.6" cy="-2.4" r=".75" fill="#ffffff"/>
            </g>
          </g>
        </svg>
      </div>
      <div class="arm-cute-loader-meta">
        <span class="arm-cute-loader-copy">${Z('小鱼正在搬运高清名器展台…', 'Little koi is fetching HD tackle studio…')}</span>
        <b class="arm-cute-loader-pct">15%</b>
      </div>
    `;
    return wrap;
  };

  const watchStageHeroImage = (hostEl, { welcomeFlourish = false } = {}) => {
    if (!hostEl) return;
    stopKoiLoader();
    let loaderEl = hostEl.querySelector(':scope > .arm-cute-loader');
    if (!loaderEl) {
      loaderEl = buildCuteKoiLoaderEl();
      hostEl.append(loaderEl);
    }
    const copyEl = loaderEl.querySelector('.arm-cute-loader-copy');
    if (copyEl) copyEl.textContent = Z('小鱼正在搬运高清名器展台…', 'Little koi is fetching HD tackle studio…');

    if (previewViewMode !== 'still') {
      loaderEl.classList.remove('is-active');
      loaderEl.style.opacity = '0';
      loaderEl.setAttribute('aria-hidden', 'true');
      return;
    }

    const heroImg = hostEl.querySelector('img.arm-preview-still-img');
    const imgPending = !heroImg || !heroImg.complete || heroImg.naturalWidth === 0;
    if (!welcomeFlourish && !imgPending) {
      loaderEl.classList.remove('is-active');
      loaderEl.style.opacity = '0';
      loaderEl.setAttribute('aria-hidden', 'true');
      return;
    }

    const fillEl = loaderEl.querySelector('.arm-cute-stream-fill');
    const pctEl = loaderEl.querySelector('.arm-cute-loader-pct');
    const rodEl = loaderEl.querySelector('.arm-koi-rod');
    const tipEl = loaderEl.querySelector('.arm-koi-tip');
    const crankEl = loaderEl.querySelector('.arm-koi-crank');
    const lineEl = loaderEl.querySelector('.arm-koi-line');
    const floatEl = loaderEl.querySelector('.arm-koi-float');
    const rippleEl = loaderEl.querySelector('.arm-koi-ripple');
    const moverEl = loaderEl.querySelector('.arm-koi-mover');
    const tiltEl = loaderEl.querySelector('.arm-koi-tilt');
    const tailEl = loaderEl.querySelector('.arm-koi-tail');

    const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    const startAt = nowMs();
    let lastTs = startAt;
    let pct = 15;
    let settled = !imgPending;
    const minEndAt = welcomeFlourish ? startAt + 240 : startAt;

    const revealLoader = () => {
      loaderEl.setAttribute('aria-hidden', 'false');
      loaderEl.style.pointerEvents = 'none';
      loaderEl.style.opacity = '1';
      loaderEl.classList.add('is-active');
    };
    if (welcomeFlourish) {
      revealLoader();
    } else {
      loaderEl.classList.remove('is-active');
      loaderEl.style.opacity = '0';
      loaderEl.setAttribute('aria-hidden', 'true');
    }

    const renderFrame = (val, ts) => {
      const clamped = Math.max(15, Math.min(100, val));
      if (fillEl) fillEl.style.width = `${clamped.toFixed(1)}%`;
      if (pctEl) pctEl.textContent = `${Math.round(clamped)}%`;
      const t = (ts - startAt) * 0.001;
      const p = (clamped - 15) / 85;
      const hopPhase = (t * 2.15) % 1;
      const hop = hopPhase < 0.52 ? Math.sin((hopPhase / 0.52) * Math.PI) : 0;
      const koiX = 86 + p * 196;
      const koiY = 53.5 - hop * 13.5 + Math.sin(t * 7.5) * 1.6;
      const tiltDeg = hop > 0.02 ? (hopPhase < 0.26 ? -16 : 14) * hop : Math.cos(t * 7.5) * 4;
      const tailDeg = Math.sin(t * 18) * (15 + hop * 7);
      const tug = hop * 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t * 5.2)) + p * 0.22;
      const tipX = 76 + p * 18 + tug * 4.8;
      const tipY = 15.5 + tug * 8.2;
      if (moverEl) moverEl.setAttribute('transform', `translate(${koiX.toFixed(1)},${koiY.toFixed(1)})`);
      if (tiltEl) tiltEl.setAttribute('transform', `rotate(${tiltDeg.toFixed(1)})`);
      if (tailEl) tailEl.setAttribute('transform', `translate(-13,0.4) rotate(${tailDeg.toFixed(1)})`);
      if (rodEl) rodEl.setAttribute('d', `M24 48.5 Q${(45 + p * 7).toFixed(1)} ${(13.5 - tug * 2).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`);
      if (tipEl) {
        tipEl.setAttribute('cx', tipX.toFixed(1));
        tipEl.setAttribute('cy', tipY.toFixed(1));
      }
      if (crankEl) crankEl.setAttribute('transform', `translate(0,1.2) rotate(${((t * 320 + p * 260) % 360).toFixed(1)})`);
      const rad = (tiltDeg * Math.PI) / 180;
      const mouthX = koiX + Math.cos(rad) * 18.8;
      const mouthY = koiY + Math.sin(rad) * 18.8;
      const ctrlX = tipX + (mouthX - tipX) * 0.45;
      const ctrlY = Math.max(tipY, mouthY) * 0.62 + (tipY + mouthY) * 0.18 + (1 - hop * 0.7) * 8.5;
      if (lineEl) lineEl.setAttribute('d', `M${tipX.toFixed(1)} ${tipY.toFixed(1)} Q${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${mouthX.toFixed(1)} ${mouthY.toFixed(1)}`);
      if (floatEl) {
        const fx = 0.22 * tipX + 0.5 * ctrlX + 0.28 * mouthX;
        const fy = 0.22 * tipY + 0.5 * ctrlY + 0.28 * mouthY;
        floatEl.setAttribute('transform', `translate(${fx.toFixed(1)},${fy.toFixed(1)}) rotate(8)`);
      }
      if (rippleEl) {
        const waveShift = Math.sin(t * 6.5) * 2.4;
        rippleEl.setAttribute('d', `M16 63 Q 56 ${(60.5 + waveShift).toFixed(1)} 96 63 T 176 63 T 256 63 T 306 63`);
      }
    };

    const dismissNow = (ts) => {
      renderFrame(100, ts || nowMs());
      stopKoiLoader();
    };

    const state = {
      el: loaderEl,
      rafId: 0,
      revealTimer: 0,
      flourishTimer: 0,
      failOpenTimer: 0,
      cleanupImg: null
    };
    koiLoaderState = state;
    if (!welcomeFlourish && !settled) {
      state.revealTimer = setTimeout(() => {
        if (koiLoaderState === state && !settled && previewViewMode === 'still') {
          revealLoader();
        }
      }, 150);
    }

    const schedulePostFlourishDismiss = () => {
      const waitMs = Math.max(0, Math.ceil(minEndAt - nowMs()) + 8);
      if (waitMs <= 10) {
        dismissNow(nowMs());
        return;
      }
      if (state.flourishTimer) clearTimeout(state.flourishTimer);
      state.flourishTimer = setTimeout(() => {
        if (koiLoaderState === state && settled) dismissNow(nowMs());
      }, waitMs);
    };

    if (settled) {
      schedulePostFlourishDismiss();
    } else if (heroImg && imgPending) {
      const onImgDone = () => {
        settled = true;
        schedulePostFlourishDismiss();
      };
      heroImg.addEventListener('load', onImgDone, { once: true });
      heroImg.addEventListener('error', onImgDone, { once: true });
      state.cleanupImg = () => {
        heroImg.removeEventListener('load', onImgDone);
        heroImg.removeEventListener('error', onImgDone);
      };
    }

    // Hard 1400ms fail-open guarantee: never stall or block clicks under hung network
    state.failOpenTimer = setTimeout(() => {
      if (koiLoaderState === state) dismissNow(nowMs());
    }, 1400);

    const step = (rafTs) => {
      if (koiLoaderState !== state || !loaderEl.isConnected) {
        stopKoiLoader();
        return;
      }
      const ts = typeof rafTs === 'number' ? rafTs : nowMs();
      const dt = Math.max(0.004, Math.min(0.06, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!settled && heroImg && heroImg.complete && heroImg.naturalWidth > 0) {
        settled = true;
      }

      if (settled) {
        if (welcomeFlourish && ts < minEndAt) {
          const frac = Math.max(0, Math.min(1, (ts - startAt) / 240));
          pct = Math.max(pct, 15 + frac * 85);
          renderFrame(pct, ts);
          state.rafId = requestAnimationFrame(step);
          return;
        }
        dismissNow(ts);
        return;
      }

      // Smooth continuous rAF advance while HTTP stream is in flight (never frozen at a static %)
      const cap = 94;
      const vel = Math.max((cap - pct) * 2.8, 22);
      pct = Math.min(cap, pct + vel * dt);
      renderFrame(pct, ts);
      state.rafId = requestAnimationFrame(step);
    };

    renderFrame(15, startAt);
    state.rafId = requestAnimationFrame(step);
  };

  const deriveLineColor = (line) => {
    const kg = line && line.breakKg ? line.breakKg : 10;
    if (kg >= 120) return '#86e8ff';
    if (kg >= 80) return '#ffd86d';
    if (kg >= 40) return '#58d39f';
    if (kg >= 20) return '#6ab7ff';
    return '#f4a7b8';
  };

  const activeReelKind = (mk) => {
    if (mk === 'sea') return 'conv';
    if (mk === 'fly') return 'fly';
    if (mk === 'ice') return 'spin';
    if (mk !== 'lure') return 'spin';
    const spotId = (game.spotDef && game.spotDef.id) || 'coast';
    return ((profile.reelPref || {})[spotId]) || 'spin';
  };

  const deriveRodSpec = (base, len, powerObj) => {
    const baseLen = (base && base.length) || len || 2.1;
    const nextLen = len || baseLen;
    return {
      ...(base || {}),
      length: nextLen,
      stiffness: powerObj && powerObj.k != null ? powerObj.k : ((base && base.stiffness) || 1),
      butt: ((base && base.butt) || 0.01) * Math.pow(nextLen / baseLen, 0.35),
      decalSub: `${nextLen.toFixed(nextLen < 1 ? 2 : 1)} m  ${(powerObj && powerObj.id) || ''}`.trim()
    };
  };

  const resolveCoutureHref = (rawUrl) => {
    if (!rawUrl) return null;
    try {
      return new URL(String(rawUrl).replace(/^\.\//, '../'), import.meta.url).href;
    } catch (_) {
      return rawUrl;
    }
  };

  const syncCoutureImgInHost = (hostEl, coutureUrl, selector, fallbackClass, altText = '') => {
    if (!hostEl || !coutureUrl) return;
    hostEl.dataset.studioTone = studioToneForUrl(coutureUrl);
    const existing = hostEl.querySelector(selector);
    if (existing) {
      if (existing.getAttribute('src') !== coutureUrl) existing.src = coutureUrl;
      return;
    }
    if (!hostEl.querySelector('img, canvas')) {
      hostEl.innerHTML = '';
      const img = document.createElement('img');
      img.className = fallbackClass;
      img.alt = altText || '';
      img.decoding = 'async';
      img.src = coutureUrl;
      hostEl.append(img);
    }
  };

  const makePreview = (family, key, title, subtitle, callouts, tip, accent, meta = {}, extra = {}) => {
    const resolvedCouture = extra.coutureUrl
      ? resolveCoutureHref(extra.coutureUrl)
      : heroStillForItem({ family, key, ...(meta || {}) });
    return {
      family,
      key,
      title,
      subtitle,
      callouts,
      tip,
      accent,
      meta,
      coutureUrl: resolvedCouture,
      ...extra
    };
  };

  const kickerForDesc = (desc = {}) => {
    const fam = desc.family || '';
    const meta = desc.meta || {};
    if (fam === 'rod') return Z('① 鱼竿 · 轮座与竿身特写', '① Rod · Blank & Seat');
    if (fam === 'reel') return meta.stage === 'line' ? Z('② 主线 · 精密线盘', '② Main Line · Spool') : Z('② 渔轮 · 机械机身', '② Reel · CNC Frame');
    if (fam === 'float' || fam === 'float-rig') return fam === 'float' ? Z('③ 台钓 · 35:1 立漂', '③ Float · 35:1 Taper') : Z('③ 鱼钩 · 裸钩微距', '③ Hook · Bare Macro');
    if (fam === 'sea-rig' || fam === 'ice-rig' || fam === 'hook') return Z('③ 钩组 · 钢丝与钩尖', '③ Rig · Hook Detail');
    if (fam === 'lure' || fam === 'fly') return fam === 'fly' ? Z('③ 飞蝇 · 手工毛钩', '③ Stream Fly · Hand-Tied') : Z('③ 拟饵 · 平躺精拍', '③ Lure · Studio Flat-Lay');
    if (fam === 'bait' || fam === 'live-bait' || fam === 'market' || fam === 'chum') return Z('④ 饵料 · 鲜活与窝料', '④ Bait & Live Tank');
    if (fam === 'landing') return Z('⑤ 起鱼利器 · 工作头特写', '⑤ Landing Gear · Head');
    return Z('名匠影棚微距', 'Studio Showcase');
  };

  const syncSelectedCardHighlight = (activeKey) => {
    if (!sectionsHostRef) return;
    sectionsHostRef.querySelectorAll('.arm-gear-card.is-selected').forEach((el) => {
      if (el.dataset.previewKey !== activeKey) el.classList.remove('is-selected');
    });
    if (activeKey) {
      sectionsHostRef.querySelectorAll('.arm-gear-card').forEach((el) => {
        if (el.dataset.previewKey === activeKey) el.classList.add('is-selected');
      });
    }
  };

  const syncHeroActionChrome = (desc) => {
    if (!previewChrome) return;
    const act = (desc && desc._heroAction) || (desc && desc.key && heroActionsByKey.get(desc.key)) || null;
    if (previewChrome.cornerPill) {
      const status = act ? act.status : 'equipped';
      if (status === 'equipped') {
        previewChrome.cornerPill.className = 'arm-visual-pill jade';
        previewChrome.cornerPill.innerHTML = '';
        previewChrome.cornerPill.append(h('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }), Z('已装备', 'Equipped'));
      } else if (status === 'locked') {
        previewChrome.cornerPill.className = 'arm-visual-pill locked';
        previewChrome.cornerPill.textContent = Z('未解锁', 'Locked');
      } else {
        previewChrome.cornerPill.className = 'arm-visual-pill';
        previewChrome.cornerPill.textContent = '';
      }
    }
    if (previewChrome.priceEl) {
      previewChrome.priceEl.textContent = act && act.priceText ? act.priceText : Z('当前装备中', 'Equipped');
    }
    if (previewChrome.ctaBtn) {
      if (act && act.btnText) {
        previewChrome.ctaBtn.textContent = act.btnText;
        previewChrome.ctaBtn.className = act.btnClass || 'btn sm jade';
        previewChrome.ctaBtn.disabled = !!act.disabled;
        previewChrome.ctaBtn.style.display = '';
        activeHeroTrigger = act.disabled ? null : act.onTrigger;
      } else {
        previewChrome.ctaBtn.textContent = Z('当前在用', 'Equipped');
        previewChrome.ctaBtn.className = 'btn sm';
        previewChrome.ctaBtn.disabled = true;
        previewChrome.ctaBtn.style.display = '';
        activeHeroTrigger = null;
      }
    }
  };

  const applyFeaturedPreview = (desc, { welcomeFlourish = false, animateInfo = true } = {}) => {
    featuredPreview = desc;
    if (!desc) return;
    const nextUrl = desc.coutureUrl || stillAssetForDescriptor(desc) || '';
    const prevUrl = lastHeroUrl;
    if (previewStage) {
      previewStage.setDescriptor(desc);
      if (nextUrl && previewStage.setStillUrl) {
        previewStage.setStillUrl(nextUrl, desc.title || '');
      }
      if (previewStage.setView) previewStage.setView(previewViewMode);
    }
    if (previewChrome && previewChrome.canvasWrap) {
      if (nextUrl) {
        previewChrome.canvasWrap.dataset.studioTone = studioToneForUrl(nextUrl);
        const prevImg = previewChrome.canvasWrap.querySelector('img.arm-preview-still-prev');
        const currImg = previewChrome.canvasWrap.querySelector('img.arm-preview-still-img');
        if (prevImg && currImg && prevUrl && prevUrl !== nextUrl) {
          if (prevImg.getAttribute('src') !== prevUrl) prevImg.src = prevUrl;
          prevImg.classList.add('is-visible');
          if (!currImg.classList.contains('is-entering')) {
            void currImg.offsetWidth;
            currImg.classList.add('is-entering');
          }
        }
      }
      watchStageHeroImage(previewChrome.canvasWrap, { welcomeFlourish });
    }
    if (nextUrl) lastHeroUrl = nextUrl;

    if (previewChrome) {
      const nextKey = desc.key || desc.title || '';
      const keyChanged = Boolean(lastRenderedHeroKey && lastRenderedHeroKey !== nextKey);
      lastRenderedHeroKey = nextKey;

      if (previewChrome.kicker) previewChrome.kicker.textContent = kickerForDesc(desc);
      previewChrome.title.textContent = desc.title || '';
      previewChrome.subtitle.textContent = desc.subtitle || '';
      if (previewChrome.callouts) {
        previewChrome.callouts.innerHTML = '';
        (desc.callouts || []).slice(0, 4).forEach((item) => {
          previewChrome.callouts.append(
            h('div', { class: 'arm-preview-callout' },
              h('b', {}, item && item.label ? item.label : Z('参数', 'Spec')),
              h('span', {}, item && item.text ? item.text : ''))
          );
        });
      }
      
      if (previewChrome.colorwayEl) {
        if (desc.family === 'lure' && desc.meta && desc.meta.lureId) {
          previewChrome.colorwayEl.style.display = 'block';
          previewChrome.colorwayEl.innerHTML = '';
          const cwTitle = h('div', { class: 'arm-cw-title', style: 'font-size:12px;font-weight:600;color:#1d3a50;margin-bottom:6px;' }, Z('🎨 拟饵高定涂装工坊', '🎨 Lure Colorway Atelier'));
          const cwRow = h('div', { class: 'arm-cw-row' });
          
          const colorways = [
            { id: 'classic', zh: '原厂经典涂装', en: 'Classic', price: 0 },
            { id: 'noctilucent_jade', zh: '🌙 夜光翡翠荧光背', en: '🌙 Noctilucent Jade', price: 1800 },
            { id: 'redhead_pearl', zh: '🔴 红头珍珠白必杀', en: '🔴 Redhead Pearl', price: 2400 },
            { id: 'electro_gold', zh: '✨ 24K 电镀流金鳞', en: '✨ Electro Gold', price: 3600 },
            { id: 'firetiger', zh: '🐯 烈焰荧光虎纹', en: '🐯 Firetiger', price: 2800 }
          ];
          
          if (!profile.lureSkins) profile.lureSkins = {};
          if (!profile.activeLureSkin) profile.activeLureSkin = {};
          
          colorways.forEach(cw => {
            const isUnlocked = cw.price === 0 || profile.lureSkins[cw.id];
            const isActive = (profile.activeLureSkin[desc.meta.lureId] || 'classic') === cw.id;
            
            const finishCls = cw.id === 'electro_gold' ? ' gold' : (cw.id === 'noctilucent_jade' ? ' jade' : '');
            const btn = h('button', {
              type: 'button',
              class: `arm-cw-swatch${isActive ? ' on' : ''}${finishCls}`,
              'data-colorway': cw.id,
              onclick: () => {
                sfx.navTick && sfx.navTick();
                sfx.click && sfx.click();
                if (!isUnlocked) {
                  spendCoins(cw.price, () => {
                    profile.lureSkins[cw.id] = true;
                    profile.activeLureSkin[desc.meta.lureId] = cw.id;
                    applyFeaturedPreview(desc, { welcomeFlourish: false, animateInfo: false });
                    if (previewStage && previewStage.refreshLureColorway) previewStage.refreshLureColorway(desc.meta.lureId);
                  });
                } else {
                  profile.activeLureSkin[desc.meta.lureId] = cw.id;
                  save();
                  applyFeaturedPreview(desc, { welcomeFlourish: false, animateInfo: false });
                  if (previewStage && previewStage.refreshLureColorway) previewStage.refreshLureColorway(desc.meta.lureId);
                }
              }
            }, Z(cw.zh, cw.en) + (isUnlocked ? '' : ` (${cw.price}G)`));
            cwRow.append(btn);
          });
          previewChrome.colorwayEl.append(cwTitle, cwRow);
        } else {
          previewChrome.colorwayEl.style.display = 'none';
        }
      }
      if (previewChrome.viewBtns) {
        previewChrome.viewBtns.still.classList.toggle('on', previewViewMode === 'still');
        previewChrome.viewBtns.spin.classList.toggle('on', previewViewMode === '3d');
      }
      syncHeroActionChrome(desc);
      syncSelectedCardHighlight(nextKey);

      if (animateInfo && keyChanged && previewChrome.infoEl) {
        previewChrome.infoEl.classList.remove('is-gliding');
        void previewChrome.infoEl.offsetWidth;
        previewChrome.infoEl.classList.add('is-gliding');
      }
    }
  };

  const setPreviewViewMode = (mode) => {
    previewViewMode = mode === 'still' ? 'still' : '3d';
    if (previewStage && previewStage.setView) previewStage.setView(previewViewMode);
    if (previewChrome && previewChrome.canvasWrap) {
      if (previewViewMode === 'still') watchStageHeroImage(previewChrome.canvasWrap, { welcomeFlourish: false });
      else stopKoiLoader();
    }
    if (previewChrome && previewChrome.viewBtns) {
      previewChrome.viewBtns.still.classList.toggle('on', previewViewMode === 'still');
      previewChrome.viewBtns.spin.classList.toggle('on', previewViewMode === '3d');
    }
  };

  const bindPreview = (attrs = {}, desc = null) => {
    if (!desc) return attrs;
    return {
      ...attrs,
      onfocusin: (e) => {
        if (attrs.onfocusin) attrs.onfocusin(e);
        applyFeaturedPreview(desc, { welcomeFlourish: false, animateInfo: true });
      }
    };
  };

  const TAI_COUTURE_FINISH = {
    '3.6': { zh: '竹金段涂 3.6m', en: '3.6m Bamboo-Gold', subZh: '近岸高频抽鲫 · 竹金大漆握把', subEn: 'Near-bank fast pole · bamboo-gold lacquer' },
    '4.5': { zh: '墨玉青瓷 4.5m', en: '4.5m Ink-Jade', subZh: '山庄清波细线 · 墨玉漆饰竿节', subEn: 'Estate finesse · ink-jade lacquer trim' },
    '5.4': { zh: '鹤银莳绘 5.4m', en: '5.4m Silver-Crane', subZh: '水库综合主战 · 银鹤云纹节口', subEn: 'All-round flagship · silver crane motif' },
    '6.3': { zh: '秋枫朱漆 6.3m', en: '6.3m Autumn-Red', subZh: '深坎远投守大鲤 · 秋红高碳竿身', subEn: 'Deep drop-off reach · autumn crimson carbon' },
    '7.2': { zh: '霁夜星蓝 7.2m', en: '7.2m Midnight-Blue', subZh: '老坑百斤镇场 · 午夜金星蓝涂装', subEn: 'Monster tamer · midnight metallic blue' }
  };

  const LURE_ROD_COUTURE = {
    UL: { zh: '溪流微物 1K 软木轮座竿', en: 'UL Trout Finesse Cork Seat' },
    L: { zh: '精细 TVS 镂空分体竿', en: 'L Light-Game TVS Split Grip' },
    ML: { zh: '3K 碳布泛用软木竿', en: 'ML Versatile 3K Graphite' },
    M: { zh: '全能 VSS 复合握把主战竿', en: 'M All-Round Fuji VSS' },
    MH: { zh: '哑光石墨碳布黑鲈主战竿', en: 'MH Matte Graphite Bass Rod' },
    H: { zh: '四轴交叉碳布重雷强枪柄竿', en: 'H Monster 4-Axis Trigger Rod' }
  };

  const SEA_ROD_COUTURE = {
    M: { zh: '深海螺旋碳布慢摇铁板竿', en: 'Offshore Slow-Pitch Jigging Rod' },
    H: { zh: '远海双锁母重型波爬抛投竿', en: 'GT Offshore Casting Popping Rod' },
    XH: { zh: 'CNC 全金属轮座立钓金枪船竿', en: 'CNC Channel-Seat Tuna Stand-Up Rod' }
  };

  const buildRodPreview = (mk, base, len, powerObj) => {
    const line = lineFor(mk) || LINES[0];
    const prettyMode = L(MODES[mk]);
    const actUpper = String(powerObj.id).toUpperCase();
    const taiMeta = mk === 'tai' ? TAI_COUTURE_FINISH[len.toFixed(1)] : null;
    const lureMeta = mk === 'lure' ? LURE_ROD_COUTURE[actUpper] : null;
    const seaMeta = mk === 'sea' ? SEA_ROD_COUTURE[actUpper] : null;
    const subNote = taiMeta
      ? Z(taiMeta.subZh, taiMeta.subEn)
      : lureMeta
        ? Z(`${len.toFixed(1)}m · ${lureMeta.zh}`, `${len.toFixed(1)}m · ${lureMeta.en}`)
        : seaMeta
          ? Z(`${len.toFixed(1)}m · ${seaMeta.zh}`, `${len.toFixed(1)}m · ${seaMeta.en}`)
          : mk === 'fly'
            ? Z(`${len.toFixed(2)}m 祖母绿石墨碳布 · 葡萄牙软木飞蝇轮座`, `${len.toFixed(2)}m forest-graphite blank & Portuguese cork seat`)
            : mk === 'ice'
              ? Z(`${len.toFixed(2)}m 精密实心碳素 · 镂空直落轮座冰钓竿`, `${len.toFixed(2)}m precision carbon skeleton-seat ice rod`)
              : Z(`${len.toFixed(len < 1 ? 2 : 1)}m 工业级单品微距棚拍`, `${len.toFixed(len < 1 ? 2 : 1)}m studio macro showcase`);
    return makePreview(
      'rod',
      `rod:${mk}:${powerObj.id}:${len.toFixed(2)}`,
      taiMeta
        ? Z(`${taiMeta.zh} · ${L(powerObj)}`, `${taiMeta.en} · ${L(powerObj)}`)
        : Z(`${prettyMode} ${L(powerObj)}`, `${prettyMode} ${L(powerObj)}`),
      subNote,
      [
        { label: Z('握把', 'Grip'), text: mk === 'sea' ? Z('高密防滑 EVA 重载握把', 'High-density EVA fighting grip') : (mk === 'fly' || mk === 'ice') ? Z('细纹天然葡萄牙软木', 'Fine-grain Portuguese cork') : Z('工业级 Fuji 机械轮座 + 握把', 'Fuji mechanical seat & ergonomic grip') },
        { label: Z('比例', 'Scale'), text: Z('32cm 真实 1:2.8 竿身握把比', 'True 1:2.8 blank-to-grip scale') },
        { label: Z('竿身', 'Blank'), text: taiMeta ? Z(`${taiMeta.zh} · ${powerObj.id}`, `${taiMeta.en} · ${powerObj.id}`) : Z(`调性 ${powerObj.id} · 原色碳布`, `${powerObj.id} raw woven carbon`) },
        { label: Z('主线', 'Line'), text: Z(`${line.breakKg}kg 主线适配`, `${line.breakKg}kg line matched`) }
      ],
      Z('默认展示 1600×1000 工业单反棚拍实图，亦可切换「3D 细节把玩」360° 旋看。', 'Shows 1600×1000 DSLR catalog macro by default; toggle 3D Inspect to orbit.'),
      '#8cbde8',
      {
        mode: mk,
        length: len,
        powerId: powerObj.id,
        rodSpec: { ...deriveRodSpec(base, len, powerObj), actionId: mk === 'tai' ? null : powerObj.id },
        actionId: mk === 'tai' ? null : powerObj.id,
        reelKind: activeReelKind(mk),
        lineStrength: line.breakKg,
        lineColor: deriveLineColor(line),
        handle: mk === 'sea' ? 0.34 : mk === 'fly' ? 0.17 : mk === 'ice' ? 0.16 : 0.26 + Math.max(0, len - 2.1) * 0.12
      }
    );
  };

  const buildReelPreview = (mk, line, reelKind = activeReelKind(mk), stage = 'reel') => {
    const isIceInline = mk === 'ice' && stage === 'reel';
    const reelTitleZh = isIceInline
      ? '高精直落前打冰钓轮'
      : reelKind === 'conv'
        ? 'CNC 窄杯深海慢摇鼓轮'
        : reelKind === 'bait'
          ? '低重心 DC 数控水滴轮'
          : reelKind === 'fly'
            ? 'CNC 大轴心溪流飞蝇轮'
            : '2500 型冷锻纺车轮';
    const reelTitleEn = isIceInline
      ? 'Inline Free-Fall Ice Reel'
      : reelKind === 'conv'
        ? 'CNC Narrow-Spool Jigging Drum'
        : reelKind === 'bait'
          ? 'Low-Profile DC Baitcaster'
          : reelKind === 'fly'
            ? 'CNC Large-Arbor Fly Reel'
            : '2500 Cold-Forged Spinning Reel';
    const isLineStage = stage === 'line';
    return makePreview(
      'reel',
      `${stage}:${mk}:${isIceInline ? 'inline' : reelKind}:${line.id}`,
      isLineStage
        ? Z(`${L(line)} · 承重 ${line.breakKg}kg`, `${L(line)} · ${line.breakKg}kg Test`)
        : Z(`${reelTitleZh} · ${line.breakKg}kg`, `${reelTitleEn} · ${line.breakKg}kg`),
      isLineStage
        ? Z(`线径 ${lineDiameter(line.id).toFixed(3)}mm · 平行密绕零售线盘棚拍`, `${lineDiameter(line.id).toFixed(3)}mm precision level-wound retail spool`)
        : Z('工业级 CNC 金属机身与线杯微距实拍', 'Industrial DSLR macro of CNC frame & spool'),
      [
        { label: isLineStage ? Z('盘体', 'Spool') : Z('线杯', 'Spool'), text: isLineStage ? Z('齐整平行卷绕 + 止线带', 'Flush parallel wind & keeper band') : Z('冷锻金属线杯精密排线', 'Cold-forged spool & neat lay') },
        { label: Z('线规', 'Line'), text: Z(`${line.breakKg}kg ${L(line)}`, `${line.breakKg}kg ${L(line)}`) },
        { label: isLineStage ? Z('材质', 'Material') : Z('轮型', 'Style'), text: isLineStage ? (line.id === 'l20' ? Z('100% 碳素隐形前导', '100% Fluorocarbon') : line.breakKg >= 20 ? Z('高密多股编织 PE', 'Multi-carrier PE braid') : Z('高透柔软原丝尼龙', 'Supple nylon monofilament')) : reelTitleZh },
        { label: Z('线径', 'Diameter'), text: `${lineDiameter(line.id).toFixed(3)}mm` }
      ],
      Z('六阶线盘与五大旗舰渔轮均配备 1 对 1 工业单反微距精拍。', 'Every line tier and flagship reel features its dedicated 1-to-1 DSLR studio macro.'),
      '#9dd7c7',
      {
        stage,
        mode: mk,
        kind: reelKind === 'inline' ? 'spin' : reelKind,
        reelStyle: isIceInline ? 'inline' : reelKind,
        lineStrength: line.breakKg,
        lineColor: deriveLineColor(line),
        lineId: line.id
      }
    );
  };

  const buildFloatPreview = (skin) => {
    const isNight = skin.id === 'rg' || skin.id === 'rb';
    return makePreview(
      'float',
      `float:${skin.id}`,
      isNight
        ? Z(`光纤夜光立漂 · ${L(skin)}尾`, `Luminous Night Float · ${L(skin)}`)
        : Z(`孔雀羽漆艺立漂 · ${L(skin)}尾`, `Peacock-Quill Urushi Float · ${L(skin)}`),
      isNight
        ? Z('35:1 超细纳米漂身 · 柔光双色电子光纤漂尾', '35:1 slender nano body · dual-tone fiber-optic night antenna')
        : Z('35:1 严选去壳孔雀羽漂身 · 一目一色高亮玻纤尾', '35:1 stripped peacock quill · segmented high-vis fiberglass antenna'),
      [
        { label: Z('细长比', 'Ratio'), text: Z('严格 35:1 竞技细身', 'True 35:1 tournament taper') },
        { label: Z('漂尾', 'Antenna'), text: `${L(skin)} · 1.0mm` },
        { label: Z('漂脚', 'Foot'), text: Z('1.2mm 笔直哑光碳脚', '1.2mm straight matte carbon foot') },
        { label: Z('场景', 'Scene'), text: isNight ? Z('黄昏 / 夜钓高辨识', 'Dusk & night high-vis') : Z('日间清波抓顿口', 'Crisp daytime bite reading') }
      ],
      Z('日间孔雀羽立漂与夜间光纤立漂均按 35:1 真实细长比平躺棚拍。', 'Daytime peacock-quill and night fiber-optic floats photographed at true 35:1 slenderness.'),
      '#f3c998',
      {
        skinId: skin.id,
        mode: 'tai',
        floatShowcase: true
      }
    );
  };

  const buildHookPreview = (mk, hookDef) => {
    const isSabiki = !!hookDef.sabiki || hookDef.id === 'sabiki';
    if (mk === 'tai') {
      const isHeavyIseama = !isSabiki && (hookDef.id === 'h8' || hookDef.id === 'h12' || hookDef.max >= 12);
      return makePreview(
        'float-rig',
        `hook:tai:${hookDef.id}`,
        isSabiki
          ? Z(`小竹荚纯裸六枚细钩 · ${L(hookDef)}`, `Ko-Aji Bare 6-Hook Row · ${L(hookDef)}`)
          : isHeavyIseama
            ? Z(`黑镍锻打伊势尼裸钩 · ${L(hookDef)}`, `Forged Black-Nickel Iseama · ${L(hookDef)}`)
            : Z(`金袖细条纯裸钩 · ${L(hookDef)}`, `Gold Sode Finesse Bare Hook · ${L(hookDef)}`),
        isSabiki
          ? Z('0.75mm 防锈锡银细钢丝 · 专攻白条麦穗入活饵桶', '0.75mm tin-silver fine wire hooks for baitfish')
          : isHeavyIseama
            ? Z('1.35mm 扁打强力粗钩条 · 专克老坑大鲤大青', '1.35mm cold-forged heavy wire for trophy carp')
            : Z('0.65mm 轻盈细钢丝平打柄 · 鲫鱼轻吸即入嘴', '0.65mm light wire spade-end Sode for wary crucian'),
        [
          { label: Z('钩型', 'Hook'), text: L(hookDef) },
          { label: Z('线径', 'Wire'), text: isSabiki ? '0.75mm Tin' : isHeavyIseama ? '1.35mm Black-Ni' : '0.65mm Satin Gold' },
          { label: Z('适口', 'Target'), text: `${hookDef.min < 0.05 ? '0.02' : hookDef.min}–${hookDef.max}kg` },
          { label: Z('状态', 'Tune'), text: Z(`配 调${(profile.floatTune || { tiao: 4 }).tiao}钓${(profile.floatTune || { diao: 2 }).diao}`, `Set ${(profile.floatTune || { tiao: 4 }).tiao} / Fish ${(profile.floatTune || { diao: 2 }).diao}`) }
        ],
        Z('100% 纯裸金属鱼钩微距棚拍（零绑线干扰），钩条粗细与弯门一目了然。', '100% bare metal hook DSLR macro for crystal-clear wire gauge and gape comparison.'),
        '#f3c998',
        {
          skinId: profile.settings.floatSkin || 'ry',
          hookScale: isSabiki ? 0.58 : hookDef.max > 10 ? 0.98 : hookDef.max > 3 ? 0.86 : 0.74,
          hookId: hookDef.id,
          hookMax: hookDef.max,
          hookName: L(hookDef),
          sabiki: isSabiki,
          preferBareHook: true,
          mode: mk
        }
      );
    }
    if (mk === 'sea') {
      return makePreview(
        'sea-rig',
        isSabiki ? 'hook:sea:sabiki' : `sea-rig:${hookDef.id}`,
        isSabiki
          ? Z(`海钓取饵六枚细钩 · ${L(hookDef)}`, `Saltwater Baitfish Hooks · ${L(hookDef)}`)
          : Z(`远海内弯重型圆钩 · ${L(hookDef)}`, `Offshore Inline Circle Hook · ${L(hookDef)}`),
        isSabiki
          ? Z('0.75mm 锡银防蚀裸钩 · 快速钓获沙丁竹荚活饵', '0.75mm anti-corrosion bare baitfish hooks')
          : Z('1.8mm 黑镍冷锻圆钩 · 90° 内弯锁死大鱼嘴角', '1.8mm forged inline circle hook locks jaw corner cleanly'),
        [
          { label: Z('钩号', 'Hook'), text: L(hookDef) },
          { label: Z('适口', 'Target'), text: `${hookDef.min < 0.05 ? '0.02' : hookDef.min}–${hookDef.max}kg` },
          { label: Z('钢丝', 'Wire'), text: isSabiki ? '0.75mm Ko-Aji' : '1.8mm Mutu Circle' },
          { label: Z('用途', 'Use'), text: isSabiki ? Z('群钓活沙丁/竹荚', 'Catch live baitfish') : Z('挂活鱼博金枪石斑', 'Live-bait pelagic & reef') }
        ],
        Z('远海重型内弯圆钩与取饵小钩均采用纯裸钩工业微距实拍。', 'Heavy inline circle hooks and Ko-Aji bait hooks shown in bare-metal macro.'),
        '#f3c998',
        { hookId: hookDef.id, hookMax: hookDef.max, hookName: L(hookDef), mode: mk, sabiki: isSabiki }
      );
    }
    if (mk === 'ice') {
      return makePreview(
        'ice-rig',
        `ice-rig:${hookDef.id}`,
        Z(`冰钓钨金水滴钩 · ${L(hookDef)}`, `Tungsten Teardrop Ice Jig Hook · ${L(hookDef)}`),
        Z('4mm 高比重切面钨金头 · 0.70mm 细刺黑镍裸钩', '4mm high-density faceted tungsten head on 0.70mm fine wire'),
        [
          { label: Z('材质', 'Head'), text: Z('高密度钨合金快沉', 'Fast-drop solid tungsten') },
          { label: Z('钩号', 'Hook'), text: L(hookDef) },
          { label: Z('适口', 'Target'), text: `${hookDef.min < 0.05 ? '0.02' : hookDef.min}–${hookDef.max}kg` },
          { label: Z('亮点', 'Focus'), text: Z('严冬轻口一吸即入', 'Effortless winter inhale') }
        ],
        Z('三色哑光钨金水滴冰钓裸钩平躺微距棚拍，直击深冰层河鲈梭鲈。', 'Bare tungsten teardrop micro-jig hooks in brushed tungsten, copper & brass.'),
        '#d0d7ff',
        { hookId: hookDef.id, hookMax: hookDef.max, hookName: L(hookDef), mode: mk }
      );
    }
    return makePreview(
      'hook',
      `hook:${mk}:${hookDef.id}`,
      Z(`${L(hookDef)} 纯裸钩微距`, `${L(hookDef)} Bare Hook Macro`),
      Z('高碳钢丝直径、钩门弧度与锥形针尖实拍', 'High-carbon wire gauge, bend & conical point macro'),
      [
        { label: Z('钩号', 'Size'), text: L(hookDef) },
        { label: Z('适口', 'Target'), text: `${hookDef.min < 0.05 ? '0.02' : hookDef.min}–${hookDef.max}kg` },
        { label: Z('用途', 'Use'), text: isSabiki ? Z('成串诱小鱼入桶', 'Sabiki for baitfish') : Z('纯裸单钩精密对比', 'Bare single-hook view') },
        { label: Z('结构', 'Build'), text: Z('内凹微倒刺 + 锥尖', 'Micro-barb & needle point') }
      ],
      Z('不同钩号按真实钢丝线径切换金袖细钩或黑镍锻造强力钩。', 'Automatically pairs fine-wire Sode or heavy forged Iseama macro by hook size.'),
      '#f3c998',
      {
        mode: mk,
        hookScale: isSabiki ? 0.65 : hookDef.max > 10 ? 1.15 : hookDef.max > 4 ? 0.94 : 0.78,
        hookId: hookDef.id,
        hookMax: hookDef.max,
        hookName: L(hookDef),
        sabiki: isSabiki
      }
    );
  };

  const buildLurePreview = (item, kind = 'lure', modeOverride = null) => {
    const id = item.id;
    const effMode = modeOverride || targetMode;
    const family = kind === 'fly' ? 'fly' : 'lure';
    const key = family === 'lure' && (id === 'pencil' || (id === 'popper' && effMode === 'sea'))
      ? `lure:sea:${id}`
      : `${family}:${id}`;
    const callouts = family === 'fly'
      ? [
        { label: Z('羽材', 'Fibres'), text: id === 'dry' ? Z('#14 灰公鸡颈毛干蝇', '#14 Grizzly hackle Adams dry') : id === 'nymph' ? Z('#12 铜钨珠头雉尾若虫', '#12 Copper tungsten pheasant nymph') : Z('#8 鹿毛白腹拟小鱼流苏', '#8 Olive-white bucktail streamer') },
        { label: Z('目标层', 'Layer'), text: id === 'dry' ? Z('水膜表层', 'Surface film') : id === 'nymph' ? Z('贴底漂流', 'Near-bottom drift') : Z('深潭掠食层', 'Predator depth lane') },
        { label: Z('工艺', 'Craft'), text: Z('手工绑制三联溪流毛钩实拍', 'Hand-tied trout fly trio macro') },
        { label: Z('视角', 'View'), text: Z('高清棚拍与 3D 羽材双检视', 'DSLR macro & 3D inspect') }
      ]
      : [
        { label: Z('本体', 'Body'), text: id === 'minnow' ? Z('95mm 香鱼鳞片悬浮米诺 + 1.2mm 薄舌板', '95mm Ayu suspending minnow & 1.2mm clear lip') : (id === 'popper' || id === 'pencil') ? (effMode === 'sea' ? Z('150mm 飞鱼红杯波爬 & 170mm 沙丁铅笔双拼', '150mm flying-fish popper & 170mm sardine stickbait') : Z('黑金雷强蛙 · 荷叶草洞防挂体', 'Black-gold Raigyo weedless frog')) : id === 'spinner' ? Z('10.5g 锤纹金柳叶 + 银水滴双亮片复合饵', '3/8oz hammered gold willow & nickel tandem spinnerbait') : id === 'softbait' ? Z('绿南瓜螺纹软虫 · 德州防挂钓组', 'Green-pumpkin ribbed softbait') : id === 'vib' ? Z('70mm 黄铜青鳞扁体无舌板 VIB', '70mm brass-shad flat-sided lipless VIB') : id === 'jig' ? Z('150g 夜光斑马纹 & 180g 银粉双慢摇铁板', '150g luminous zebra & 180g silver-pink slow jigs') : Z('工业级拟饵平躺棚拍', 'Industrial flat-lay lure macro') },
        { label: Z('钩组', 'Hooks'), text: id === 'softbait' ? Z('曲柄防挂钩藏尖配装', 'Weedless offset worm hook') : id === 'popper' && effMode !== 'sea' ? Z('贴身双钩专克荷叶黑鱼', 'Twin weedless hooks for snakehead') : id === 'jig' ? Z('一体冲压不锈钢八字环眼', 'Integrated stainless figure-8 eyelets') : id === 'spinner' ? Z('#3/0 黑镍锻打单钩 + 转环', 'Forged #3/0 single hook & bearing swivel') : Z('4mm 双圈 + 平躺黑镍三本钩', '4mm split rings & flat-resting #6 trebles') },
        { label: Z('泳层', 'Lane'), text: (id === 'popper' || id === 'pencil') ? Z('表层炸水诱爆', 'Topwater strike') : id === 'softbait' ? Z('乱石草底精细跳底', 'Bottom hop') : id === 'jig' ? Z('22–95m 深海飘落截杀', 'Deep-water flutter fall') : Z('中层抽停 / 匀速搜索', 'Mid-water search') },
        { label: Z('呈现', 'Stage'), text: Z('重力自然平躺 · 1:1 真实五金比例', 'Natural gravity flat-lay · true hardware scale') }
      ];
    return makePreview(
      family,
      key,
      id === 'popper' && effMode !== 'sea'
        ? Z(`${L(item)} · 黑金雷强蛙`, `${L(item)} · Raigyo Frog`)
        : id === 'softbait'
          ? Z(`${L(item)} · 绿南瓜软饵`, `${L(item)} · Green-Pumpkin Softbait`)
          : L(item),
      family === 'fly'
        ? Z('手工绑制干蝇 · 若虫 · 流苏毛钩微距实拍', 'Hand-tied dry, nymph & streamer DSLR macro')
        : Z('工业单反重力平躺微距实拍 / 3D 双视角', 'True-scale flat-lay DSLR macro & 3D inspect'),
      callouts,
      Z('全部硬饵、亮片、软虫、铁板与飞蝇均配备 1 对 1 工业微距精拍。', 'Every hardbait, spinnerbait, softplastic, metal jig and fly has its 1-to-1 DSLR macro.'),
      family === 'fly' ? '#d8c4f4' : '#9fd8ef',
      family === 'fly'
        ? { flyId: id, mode: effMode }
        : { lureId: id, mode: effMode }
    );
  };

  const buildBaitPreview = (id, title, extra = {}) => {
    const isMarket = !!extra.market;
    const isLive = !!extra.live;
    const family = isMarket ? 'market' : isLive ? 'live-bait' : 'bait';
    const key = isMarket
      ? `market:${id}`
      : isLive
        ? `live:${id}`
        : `bait:${extra.bucket ? 'bucket' : id}`;
    return makePreview(
      family,
      key,
      title,
      isMarket
        ? Z('304 不锈钢碎冰海鲜饵盘实拍', 'Brushed 304 stainless crushed-ice seafood tray')
        : extra.bucket
          ? Z('清透富氧微泡活饵舱实拍', 'Crystal oxygenated micro-bubble live well')
          : Z('1:1 垂钓自然饵料微距棚拍', '1-to-1 natural hook-bait DSLR macro'),
      [
        { label: Z('形态', 'Form'), text: isMarket ? Z('碎冰保鲜整只海产', 'Whole chilled marine bait on flake ice') : extra.bucket ? Z('打氧微泡 + 鲜活游姿', 'Fine aeration bubbles & lively swim') : Z('真实颗粒纤维微距质感', 'Crisp natural grain & fiber macro') },
        { label: Z('用途', 'Use'), text: extra.note || Z('挂钩 / 诱聚大物', 'Hook bait & predator magnet') },
        { label: Z('呈现', 'Studio'), text: Z('1600×1000 单品独立精拍', '1600×1000 dedicated studio shot') },
        { label: Z('细节', 'Detail'), text: extra.detail || Z('零鱼钩零杂物纯净目录照', 'Clean unhooked catalog presentation') }
      ],
      Z('玉米、搓饵、蚯蚓、红虫、活晶虾、海淡活饵舱与海鲜冰盘均已独立单品化。', 'Dedicated 1-to-1 studio macros for sweetcorn, dough, worms, live shrimp, live tanks & seafood.'),
      isLive ? '#c6dfb2' : '#f3d0aa',
      {
        baitId: extra.bucket ? 'bucket' : id,
        liveId: isLive ? id : null,
        marketId: isMarket ? id : null,
        market: isMarket,
        live: isLive,
        mode: targetMode,
        liveLook: isLive && SPECIES[id] ? SPECIES[id].look : null,
        bucket: !!extra.bucket
      }
    );
  };

  const buildChumPreview = () => makePreview(
    'chum',
    'chum',
    Z('秘制五谷南极虾打窝料', 'Artisan Grain & Krill Groundbait Chum'),
    Z('甜玉米粒 · 麦麸 · 冻干南极虾粉 · 谷物颗粒打窝勺实拍', 'Sweetcorn, wheat bran, krill flakes & extruded grain pellets in bait scoop'),
    [
      { label: Z('配方', 'Blend'), text: Z('整粒甜玉米 + 麦麸 + 虾粉颗粒', 'Whole corn, bran, krill & pellets') },
      { label: Z('状态', 'Form'), text: Z('打窝勺 + 手捏紧实窝团', 'Angler scoop & compressed groundbait balls') },
      { label: Z('库存', 'Stock'), text: Z(`当前持有 ×${profile.chum || 0} 团`, `Owned ×${profile.chum || 0} balls`) },
      { label: Z('功效', 'Effect'), text: Z('快速聚鱼留窝，显著提口', 'Draws & holds big fish over your swim') }
    ],
    Z('岸边右侧点击「打窝」即可投下五谷腥香窝团快速聚拢底层大鱼。', 'Toss chum balls waterside to concentrate carp and trophy bottom feeders.'),
    '#f3d0aa',
    { baitId: 'chum', mode: targetMode }
  );

  const buildLandingPreview = (item) => makePreview(
    'landing',
    `landing:${item.id}`,
    `${item.icon} ${Z(item.zh, item.en)}`,
    item.id === 'harpoon'
      ? Z('CNC 缎面钛金三叉头 + 22mm 3K 碳纤直柄局部实拍', 'CNC satin Ti-brass 3-prong head & 22mm 3K carbon shaft')
      : item.id === 'gaff'
        ? Z('8mm 冷锻 316 不锈钢提鱼钩头 + 3K 碳纤柄实拍', '8mm cold-forged 316 stainless hook head & 3K carbon pole')
        : Z('深枪灰水滴铝圈 + 清透蜂窝硅胶护鳞深网兜实拍', 'Gunmetal teardrop hoop & clear hex fish-safe silicone mesh'),
    [
      { label: Z('器械', 'Tool'), text: Z(item.shortZh, item.shortEn) },
      { label: Z('工作头', 'Head'), text: item.id === 'harpoon' ? Z('13cm 缎面钛金三叉 + M8 锁套', '13cm satin Ti-gold fork & M8 ferrule') : item.id === 'gaff' ? Z('90mm 宽冷锻 316 提鱼弯钩', '90mm wide 316 marine lifting hook') : Z('40cm 水滴铝圈 + 软硅胶深兜', '40cm teardrop hoop & soft silicone bag') },
      { label: Z('策略', 'Strategy'), text: Z(item.subZh, item.subEn) },
      { label: Z('竿柄', 'Shaft'), text: Z('22mm 真实比例 3K 哑光碳纤柄', 'True-scale 22mm matte 3K carbon shaft') }
    ],
    Z('切换起鱼方案时，顶部展台即刻呈现对应工作头与 3K 碳纤直柄微距棚拍。', 'Selecting a landing strategy displays its true-scale working head & 3K carbon shaft macro.'),
    '#f0bad0',
    { kind: item.id }
  );

  const fallbackPreviewForState = () => {
    const g = GEAR[targetMode] || GEAR.tai;
    const spotId = (game.spotDef && game.spotDef.id) || (targetMode === 'sea' ? 'coast' : 'reservoir');
    const base = (tackleFor(spotId, targetMode) || {}).rod || { length: g.lens[1] || g.lens[0], stiffness: 1 };
    const pk = (profile.gear && profile.gear[targetMode]) || {};
    const curLen = pk.len || base.length;
    const curPowObj = g.powers.find((p) => p.id === pk.power) || rodPowerNear(targetMode, base.stiffness || 1) || g.powers[0];
    const curLine = lineFor(targetMode) || LINES[0];
    const curHook = hookFor(targetMode);
    const curLandId = (profile.settings && profile.settings.landingGear) || 'auto';
    const curLand = LANDING_MODES.find((x) => x.id === curLandId) || LANDING_MODES[0];
    if (cat === 'lines') return buildReelPreview(targetMode, curLine, activeReelKind(targetMode), 'line');
    if (cat === 'hooks') return buildHookPreview(targetMode, curHook);
    if (cat === 'lures') {
      if (targetMode === 'fly') return buildLurePreview(FLIES.find((f) => f.id === (profile.fly || 'dry')) || FLIES[0], 'fly');
      if (targetMode === 'sea' && profile.seaTopLure === 'pencil') return buildLurePreview({ id: 'pencil', zh: '沙丁全息铅笔', en: 'Sardine Pencil' }, 'lure');
      return buildLurePreview(LURES.find((x) => x.id === profile.lure) || LURES[0], 'lure');
    }
    if (cat === 'baits') {
      if (profile.liveBait) return buildBaitPreview(profile.liveBait, spName(profile.liveBait), { live: true, bucket: true, note: Z('当前挂活饵', 'Current live bait'), detail: Z('增氧桶视角', 'Bucket view') });
      const bait = BAITS.find((x) => x.id === profile.bait) || BAITS[0];
      return buildBaitPreview(bait.id, L(bait), { note: Z('当前鱼饵', 'Current bait'), detail: Z('钩饵实物近看', 'Macro bait close-up') });
    }
    if (cat === 'landing') return buildLandingPreview(curLand);
    return buildRodPreview(targetMode, base, curLen, curPowObj);
  };

  function renderSpecChip(metric) {
    if (!metric) return null;
    return h('span', { class: 'arm-spec-chip' },
      h('b', {}, metric.label),
      metric.value);
  }

  const STATUS_BADGE_RE = /^(当前尺段|Selected|装备中|Equipped|未拥有|Unowned|路亚使用中|Active|标配实装|已装上|当前钩号|水面备饵|Standby|深层主力|Deep Core|当前立漂|已挂别针|Clipped|已绑毛钩|Tied|挂钩中|On Hook|当前启用)$/i;

  function renderGearCard({ preview, active = false, title, badges = [], summary = '', metrics = [], price, action }) {
    const cleanBadges = (badges || []).filter(Boolean);
    const hasUnownedWarn = cleanBadges.some((b) => b.classList && b.classList.contains('warn') && /未拥有|Unowned/i.test(b.textContent || ''));
    const actionTxt = action ? (action.textContent || '').trim() : '';
    const isBuyUnlock = !active && action && action.classList && action.classList.contains('seal') && /^(购买并|去补买|Buy &|Buy$)/i.test(actionTxt) && !/再买|Spare|\+/i.test(actionTxt);
    const visualStatus = active ? 'equipped' : (hasUnownedWarn || isBuyUnlock) ? 'locked' : '';

    const visual = h('div', { class: 'arm-gear-visual' });
    if (preview) {
      if (preview.coutureUrl) {
        syncCoutureImgInHost(visual, preview.coutureUrl, 'img.arm-gear-art', 'arm-gear-art', preview.title || String(title || ''));
      } else {
        previewStudio.attachThumbnail(visual, preview);
      }
    }
    if (visualStatus === 'equipped') {
      visual.append(h('span', { class: 'arm-visual-pill jade' }, h('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }), Z('已装备', 'Equipped')));
    } else if (visualStatus === 'locked') {
      visual.append(h('span', { class: 'arm-visual-pill locked' }, Z('未解锁', 'Locked')));
    }

    const extraChips = cleanBadges.filter((b) => {
      if (b.classList && b.classList.contains('fskin')) return true;
      const txt = (b.textContent || '').trim();
      return txt && !STATUS_BADGE_RE.test(txt);
    });

    if (action && action.classList && !action.classList.contains('sm')) {
      action.classList.add('sm');
    }

    const previewKey = (preview && (preview.key || preview.title)) || String(title || '');
    if (preview) {
      const heroAct = {
        status: visualStatus,
        priceText: price ? (price.textContent || '').trim() : '',
        btnText: actionTxt,
        btnClass: action ? `${action.className}` : 'btn sm',
        disabled: action ? !!action.disabled : false,
        onTrigger: action && !action.disabled ? () => action.click() : null
      };
      preview._heroAction = heroAct;
      if (previewKey) heroActionsByKey.set(previewKey, heroAct);
    }

    const isSelected = Boolean(featuredPreview && (featuredPreview.key || featuredPreview.title) === previewKey);
    const cardIdx = cardAnimCursor++;
    const cardEl = h('div', {
      class: `cell arm-gear-card ${active ? 'on' : ''} ${isSelected ? 'is-selected' : ''} ${shouldAnimateCards ? 'is-entering' : ''}`.trim(),
      'data-preview-key': previewKey,
      'data-search-hay': expandArmorySearchHay(`${String(title || '')} ${summary || ''} ${(preview && preview.subtitle) || ''} ${previewKey}`),
      tabindex: '0',
      onmousedown: (e) => {
        if (e.target && e.target.closest && e.target.closest('input, select')) return;
        // Prevent browser auto-scroll-on-focus jump when clicking partially visible cards
        e.preventDefault();
      },
      onclick: (e) => {
        if (e.target && e.target.closest && e.target.closest('button, a, input')) return;
        if (preview) {
          sfx.click();
          applyFeaturedPreview(preview, { welcomeFlourish: false, animateInfo: true });
        }
      },
      onkeydown: (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === cardEl && preview) {
          e.preventDefault();
          sfx.click();
          applyFeaturedPreview(preview, { welcomeFlourish: false, animateInfo: true });
        }
      }
    },
      visual,
      h('div', { class: 'arm-gear-body' },
        h('div', { class: 'arm-gear-title', title: String(title || '') }, title),
        h('div', { class: 'arm-gear-summary', title: summary || '' }, summary || ''),
        h('div', { class: 'arm-gear-tags' }, ...metrics.slice(0, 2).map(renderSpecChip), ...extraChips),
        h('div', { class: 'arm-gear-footbar' }, price, action))
    );
    cardEl.style.setProperty('--card-i', String(cardIdx));
    return cardEl;
  }

  function renderPreviewShowcase() {
    const desc = featuredPreview || fallbackPreviewForState();
    featuredPreview = desc;

    const canvasWrap = h('div', { class: 'arm-preview-canvas-wrap arm-stage' });
    const cornerPill = h('span', { class: 'arm-visual-pill' });
    const kickerEl = h('div', { class: 'arm-preview-kicker' }, kickerForDesc(desc));
    const titleEl = h('h3', {}, desc.title || '');
    const subtitleEl = h('div', { class: 'arm-preview-sub' }, desc.subtitle || '');
    const calloutsEl = h('div', { class: 'arm-preview-callouts' });
    const colorwayEl = h('div', { class: 'arm-colorway-swatches', style: 'display: none; margin-top: 8px;' });
    const priceEl = h('span', { class: 'arm-preview-price' }, '');
    const ctaBtn = h('button', {
      type: 'button',
      class: 'btn sm jade',
      onclick: () => {
        if (typeof activeHeroTrigger === 'function') activeHeroTrigger();
      }
    }, Z('当前在用', 'Equipped'));
    const stillBtn = h('button', {
      type: 'button',
      class: `arm-preview-mode ${previewViewMode === 'still' ? 'on' : ''}`,
      'data-preview-mode': 'still',
      onclick: () => { sfx.click(); setPreviewViewMode('still'); }
    }, Z('📷 影棚精拍', '📷 Studio Shot'));
    const spinBtn = h('button', {
      type: 'button',
      class: `arm-preview-mode ${previewViewMode === '3d' ? 'on' : ''}`,
      'data-preview-mode': '3d',
      onclick: () => { sfx.click(); setPreviewViewMode('3d'); }
    }, Z('🔄 3D 微距', '🔄 3D Macro'));

    const info = h('div', { class: 'arm-preview-info' },
      h('div', { class: 'arm-preview-toprow' },
        kickerEl,
        h('div', { class: 'arm-preview-mode-toggle', role: 'tablist' }, stillBtn, spinBtn)),
      h('div', { class: 'arm-preview-head' },
        titleEl,
        subtitleEl),
      calloutsEl,
      h('div', { class: 'arm-preview-actions' }, priceEl, ctaBtn));

    const shell = h('div', { class: 'arm-preview-stage' }, canvasWrap, colorwayEl, info);
    previewChrome = {
      canvasWrap,
      cornerPill,
      infoEl: info,
      kicker: kickerEl,
      title: titleEl,
      subtitle: subtitleEl,
      callouts: calloutsEl,
      colorwayEl,
      priceEl,
      ctaBtn,
      viewBtns: { still: stillBtn, spin: spinBtn }
    };
    previewStage = previewStudio.mountStage(canvasWrap, desc);
    canvasWrap.append(cornerPill);
    if (previewStage && previewStage.setView) previewStage.setView(previewViewMode);
    return shell;
  }

  const refreshLiveRigIfSafe = () => {
    dirtyLive = true;
    const m = game.mode;
    if (game.state === 'play' && m && ['ready', 'waiting', 'settling', 'retrieve', 'drift', 'jig'].includes(m.state)) {
      if (METHOD_KEYS.includes(game.modeId)) {
        game.setMode(game.modeId);
      }
    }
    if (ui.refresh) ui.refresh();
  };

  const spendCoins = (price, onOk) => {
    if (!isDev && (profile.coins || 0) < price) {
      sfx.wrong && sfx.wrong();
      ui.toast(Z('金币不足，可先卖鱼、做质检任务或在小铺底部领模拟补给。', 'Not enough coins.'));
      return false;
    }
    if (!isDev) profile.coins -= price;
    onOk();
    save();
    sfx.coin && sfx.coin();
    if (ui.refresh) ui.refresh();
    return true;
  };

  // Ensure existing open modals close cleanly before opening the unified hub
  document.querySelectorAll('#ui .modal').forEach((m) => {
    const x = m.querySelector(':scope > .paper > .x');
    if (x) x.click();
  });

  let cleanupArmoryTour = null;
  ui.modal((paper, close) => {
    paper.id = 'armory';
    paper.classList.add('arm-paper');
    paper.style.removeProperty('width');
    const root = h('div', { class: 'arm-root' });
    paper.append(root);

    let activeArmoryTour = null;
    let searchQuery = '';

    const headHost = h('header', { class: 'arm-head' });
    const topBarHost = h('div', { class: 'arm-topbar-slot' });
    const rigBarHost = h('div', { class: 'arm-rigbar-slot' });
    
    const bannerHost = h('div', { class: 'arm-banner-slot' });
    bannerHost.innerHTML = renderForecastBanner(Z(true, false));
    
    const topChrome = h('div', { class: 'arm-atelier-chrome' }, bannerHost, topBarHost, rigBarHost);

    const catsHost = h('div', { class: 'arm-cats-slot' });
    const searchClear = h('button', {
      type: 'button',
      id: 'armory-search-clear-slimshi',
      class: 'arm-search-clear',
      'aria-label': Z('清空搜索', 'Clear search'),
      hidden: true,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        searchQuery = '';
        searchInput.value = '';
        searchClear.hidden = true;
        applySearchFilter();
      }
    }, '×');
    const searchInput = h('input', {
      type: 'search',
      id: 'armory-search-slimshi',
      class: 'arm-search-in',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
      placeholder: Z('🔍 搜竿 / 轮 / 线 / 漂 / 拟饵 / 鱼饵…', '🔍 Search rod / reel / line / float / lure / bait…'),
      'aria-label': Z('搜索装备', 'Search gear'),
      oninput: (e) => {
        const prev = searchQuery;
        searchQuery = (e.currentTarget.value || '').trim().toLowerCase();
        searchClear.hidden = !searchQuery;
        const needExpand = !!(searchQuery && (!prev || cat !== 'all'));
        if (searchQuery && cat !== 'all') cat = 'all';
        if (needExpand) paint({ preserveScroll: true });
        else applySearchFilter();
      }
    });
    const searchWrap = h('label', { class: 'arm-search-wrap' },
      h('span', { 'aria-hidden': 'true', style: 'font-size:13px;opacity:.65' }, '🔍'),
      searchInput,
      searchClear
    );
    const catalogToolbar = h('div', { class: 'arm-catalog-toolbar' }, catsHost, searchWrap);

    const scrollBox = h('div', { class: 'arm-scroll' });
    const sectionsHost = h('div', { class: 'arm-sections' });
    sectionsHostRef = sectionsHost;
    scrollBox.append(sectionsHost);

    const heroStageEl = renderPreviewShowcase();
    const catalogPane = h('div', { class: 'arm-catalog-pane' }, catalogToolbar, scrollBox);
    const inspectorPane = h('aside', { class: 'arm-inspector-pane' }, heroStageEl);
    const splitWrap = h('div', { class: 'arm-atelier-split' }, catalogPane, inspectorPane);

    cleanupArmoryTour = () => {
      if (activeArmoryTour && activeArmoryTour.active) activeArmoryTour.end(false);
      activeArmoryTour = null;
    };
    const wfBar = h('div', { class: 'fida-wf-ctxbar arm-wf-ctxbar' },
      h('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'spots', onclick: () => ui.jumpTo && ui.jumpTo('spots') }, Z('📍 换钓场·钓法', '📍 Change swim')),
      h('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'dex', onclick: () => ui.jumpTo && ui.jumpTo('dex') }, Z('📖 图鉴查目标鱼饵', '📖 Dex for bait')),
      h('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'pets', onclick: () => ui.jumpTo && ui.jumpTo('pets') }, Z('🐾 岸边陪钓萌宠', '🐾 Shore pet')),
      h('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'wealth', onclick: () => ui.jumpTo && ui.jumpTo('wealth', { tab: 'boutique' }) }, Z('💰 赚金币/精品坊', '💰 Coins & boutique'))
    );
    root.append(headHost, wfBar, topChrome, splitWrap);

    function applySearchFilter() {
      const q = searchQuery;
      if (searchClear) searchClear.hidden = !q;
      for (const card of sectionsHost.querySelectorAll('.arm-gear-card')) {
        if (!q) {
          card.style.display = '';
          card.classList.remove('arm-search-hit');
        } else {
          const hay = (card.dataset.searchHay || card.textContent || '').toLowerCase();
          const hit = hay.includes(q);
          card.style.display = hit ? '' : 'none';
          card.classList.toggle('arm-search-hit', hit);
        }
      }
      for (const grid of sectionsHost.querySelectorAll('.arm-card-grid, .arm-wide-grid')) {
        const cards = [...grid.querySelectorAll('.arm-gear-card')];
        const any = !q || cards.some((c) => c.style.display !== 'none');
        grid.style.display = any ? '' : 'none';
      }
    }

    function startArmoryTour() {
      if (activeArmoryTour && activeArmoryTour.active) {
        activeArmoryTour.end(false);
        return;
      }
      const mkTour = createSlimTour || window.__fidaCreateSlimTour;
      if (typeof mkTour !== 'function') return;
      activeArmoryTour = mkTour({
        scopeEl: paper,
        zh: () => profile.settings.lang !== 'en',
        storageKey: 'fida_tour_armory_slimshi',
        steps: [
          {
            sel: '.arm-top-capsules',
            title: () => Z('切换钓法与装备库/商店', 'Switch Method & Locker/Shop'),
            body: () => Z('顶部一键切换台钓、路亚、海钓、飞蝇与冰钓配装，右侧可在「我的装备箱」与「渔具小铺」间自由切换。', 'Switch fishing methods at the top and toggle between your owned locker and the tackle shop.')
          },
          {
            sel: '.arm-rigbar-slot',
            title: () => Z('一线到底 · 五步可视化链路', '5-Step Visual Rig Chain'),
            body: () => Z('实时展示当前「竿 → 轮/线 → 钩/漂/饵 → 起鱼器」完整搭配与竿线平衡体检，点击任意环节直达对应分类。', 'Inspect your live Rod → Line/Reel → Hook/Float → Bait → Landing setup and rod-line balance check.')
          },
          {
            sel: '.arm-catalog-pane',
            title: () => Z('左栏分类检索 · 悬停免点击直滚', 'Hover-Scrollable Gear Catalog'),
            body: () => Z('鼠标悬停左栏任意位置直接拨动滚轮即可丝滑浏览全部装备卡片，也可用搜索框秒找目标拟饵或鱼竿。', 'Hover anywhere and spin the mouse wheel without clicking to browse gear cards, or filter by keyword.')
          },
          {
            sel: '.arm-inspector-pane',
            title: () => Z('右栏常驻影棚精拍 & 3D 微距台', 'Persistent Studio & 3D Inspector'),
            body: () => Z('点击任意卡片右侧即刻交叉淡入淡出展示高清实拍图，亦可切换「🔄 3D 微距」拖拽旋转检视细节并一键换装！', 'Click any card to crossfade its DSLR studio photo on the right, toggle 3D Macro orbit view, and equip in 1 click!')
          }
        ]
      });
      activeArmoryTour.start(0);
    }

    function getRigSummary(mk) {
      const g = GEAR[mk] || GEAR.tai;
      const spotId = (game.spotDef && game.spotDef.id) || 'reservoir';
      const base = (tackleFor(spotId, mk) || {}).rod || { length: g.lens[1] || g.lens[0], stiffness: 1 };
      const pk = (profile.gear && profile.gear[mk]) || {};
      const curLen = pk.len || base.length;
      const curPowId = pk.power || rodPowerNear(mk, base.stiffness || 1).id;
      const curPowObj = g.powers.find((p) => p.id === curPowId) || rodPowerNear(mk, base.stiffness || 1);
      const rodKg = rodRatingFor(mk, curPowObj.id);

      const curLine = lineFor(mk) || LINES[0];
      const lineKg = curLine.breakKg;
      const liftKg = liftKgFor(mk, lineKg);
      const reelSpot = (game.spotDef && game.spotDef.id) || 'coast';
      const curReel = ((profile.reelPref || {})[reelSpot]) || 'spin';
      const curDragPct = Math.round(((profile.drag && profile.drag[mk]) || 0.55) * 100);

      const hk = hookFor(mk);
      const hkMinTxt = hk.min < 0.05 ? '0.02' : String(hk.min);
      const tn = profile.floatTune || (profile.floatTune = { tiao: 4, diao: 2 });
      const diff = tn.tiao - tn.diao;
      const diffTag = diff <= 1 ? Z('灵', 'Sens') : diff >= 4 ? Z('钝', 'Heavy') : Z('稳', 'Bal');

      const curLure = LURES.find((b) => b.id === profile.lure) || LURES[0];
      const curFly = FLIES.find((f) => f.id === (profile.fly || 'dry')) || FLIES[0];
      const curBait = BAITS.find((b) => b.id === profile.bait) || BAITS[0];
      const seaTop = profile.seaTopLure === 'pencil' ? Z('铅笔饵', 'Pencil') : Z('波爬', 'Popper');

      const curLandId = (profile.settings && profile.settings.landingGear) || 'auto';
      const curLand = LANDING_MODES.find((x) => x.id === curLandId) || LANDING_MODES[0];

      // Step 3 adapts naturally to the target fishing method
      let step3;
      if (mk === 'tai') {
        step3 = {
          key: 'rig',
          cat: 'hooks',
          pastel: 'apricot',
          stepLbl: Z('③ 浮漂与鱼钩', '③ Float & Hook'),
          main: Z(`调${tn.tiao}钓${tn.diao}(${diffTag}) · ${L(hk)}`, `Set ${tn.tiao}/Fish ${tn.diao} · ${L(hk)}`),
          sub: hk.sabiki
            ? Z('六本串钩 · 专钓小鱼入桶', '6-hook sabiki for baitfish')
            : Z(`适钓 ${hkMinTxt}–${hk.max} kg`, `Target ${hkMinTxt}–${hk.max} kg`)
        };
      } else if (mk === 'lure') {
        step3 = {
          key: 'rig',
          cat: 'lures',
          pastel: 'apricot',
          stepLbl: Z('③ 路亚拟饵', '③ Lure'),
          main: `${L(curLure)} · ${curLure.g || 10}g`,
          sub: Z('加强别针 + 血槽三本钩', 'Cross-lock snap & trebles')
        };
      } else if (mk === 'fly') {
        step3 = {
          key: 'rig',
          cat: 'lures',
          pastel: 'apricot',
          stepLbl: Z('③ 飞蝇毛钩', '③ Stream Fly'),
          main: L(curFly),
          sub: curFly.id === 'dry'
            ? Z('浮水膜 · 诱鳟破水吸食', 'Floats on surface film')
            : curFly.id === 'nymph'
              ? Z('沉底漂流 · 攻急流大鳟', 'Drifts deep in current')
              : Z('仿逃窜小鱼 · 攻深潭巨物', 'Darting minnow streamer')
        };
      } else if (mk === 'sea') {
        step3 = {
          key: 'rig',
          cat: 'hooks',
          pastel: 'apricot',
          stepLbl: Z('③ 海钓钩组', '③ Sea Rig'),
          main: L(hk),
          sub: hk.sabiki
            ? Z(`串钩钓活饵 · 水面备${seaTop}`, `Sabiki · Topwater ${seaTop}`)
            : Z(`适钓 ${hkMinTxt}–${hk.max}kg · 备${seaTop}`, `${hkMinTxt}–${hk.max}kg · ${seaTop}`)
        };
      } else {
        step3 = {
          key: 'rig',
          cat: 'hooks',
          pastel: 'apricot',
          stepLbl: Z('③ 冰钓钩组', '③ Ice Rig'),
          main: L(hk),
          sub: hk.sabiki
            ? Z('串钩群钓小饵鱼入桶', 'Sabiki for live baitfish')
            : Z(`冰洞适钓 ${hkMinTxt}–${hk.max} kg`, `Ice hole ${hkMinTxt}–${hk.max} kg`)
        };
      }

      // Step 4: Bait / Live-Bait Bucket
      let baitMain;
      if (profile.liveBait && (mk === 'tai' || mk === 'sea' || mk === 'ice')) {
        baitMain = Z(`鲜活${spName(profile.liveBait)} ×${baitBucket.count(profile.liveBait)}`, `Live ${spName(profile.liveBait)} ×${baitBucket.count(profile.liveBait)}`);
      } else if (mk === 'lure') {
        baitMain = Z('拟饵直钓（免挂真饵）', 'Artificial lure (no bait)');
      } else if (mk === 'fly') {
        baitMain = Z('毛钩拟虫（免挂真饵）', 'Feathered fly (no bait)');
      } else {
        baitMain = L(curBait);
      }

      const steps = [
        {
          key: 'rods',
          cat: 'rods',
          pastel: 'sky',
          stepLbl: Z('① 鱼竿', '① Rod'),
          main: `${curLen.toFixed(curLen < 1 ? 2 : 1)}m · ${L(curPowObj)}`,
          sub: Z(`护竿上限 ≈ ${rodKg.toFixed(1)} kg`, `Safe limit ≈ ${rodKg.toFixed(1)} kg`)
        },
        {
          key: 'lines',
          cat: 'lines',
          pastel: 'mint',
          stepLbl: mk === 'lure' ? Z('② 主线·渔轮', '② Line & Reel') : Z('② 主线', '② Main Line'),
          main: Z(`${L(curLine)} · 承重 ${lineKg} kg`, `${L(curLine)} · ${lineKg} kg`),
          sub: mk === 'lure'
            ? Z(`${curReel === 'bait' ? '水滴轮' : '纺车轮'} · 泄力 ${curDragPct}%`, `${curReel === 'bait' ? 'Baitcast' : 'Spinning'} · Drag ${curDragPct}%`)
            : mk === 'tai'
              ? Z(`直接飞鱼 ≤ ${liftKg.toFixed(1)} kg`, `Swing lift ≤ ${liftKg.toFixed(1)} kg`)
              : Z(`泄力 ${curDragPct}% · 飞鱼 ≤ ${liftKg.toFixed(1)} kg`, `Drag ${curDragPct}% · Lift ≤ ${liftKg.toFixed(1)} kg`)
        },
        step3,
        {
          key: 'baits',
          cat: 'baits',
          pastel: 'iris',
          stepLbl: Z('④ 鱼饵·活饵桶', '④ Bait & Bucket'),
          main: baitMain,
          sub: Z(`活饵桶 ${baitBucket.total()} 尾 · 窝料 ×${profile.chum || 0}`, `Bucket ${baitBucket.total()} · Chum ×${profile.chum || 0}`)
        },
        {
          key: 'landing',
          cat: 'landing',
          pastel: 'blossom',
          stepLbl: Z('⑤ 起鱼利器', '⑤ Landing'),
          main: `${curLand.icon} ${Z(curLand.shortZh, curLand.shortEn)}`,
          sub: Z(curLand.subZh, curLand.subEn)
        }
      ];

      // Rod-Line Health Check
      let health;
      if (lineKg > rodKg * 1.12) {
        const severe = lineKg > rodKg * 1.55;
        health = {
          tone: severe ? 'bad' : 'warn',
          jumpCat: 'lines',
          bounceKey: 'lines',
          text: Z(
            `💡 主线(${lineKg}kg)比竿子(${rodKg.toFixed(1)}kg)硬，中大鱼易断竿，点 ② 主线换细一号`,
            `💡 Line (${lineKg}kg) > Rod (${rodKg.toFixed(1)}kg) — snap risk! Tap ② for lighter line`
          )
        };
      } else if (lineKg < rodKg * 0.42) {
        health = {
          tone: 'warn',
          jumpCat: 'lines',
          bounceKey: 'lines',
          text: Z(
            `💡 主线(${lineKg}kg)偏细，遇大鱼易切线，点 ② 主线换粗一号更能发挥硬竿实力`,
            `💡 Line (${lineKg}kg) is light for ${rodKg.toFixed(1)}kg rod — tap ② to spool heavier line`
          )
        };
      } else {
        health = {
          tone: 'ok',
          jumpCat: null,
          bounceKey: null,
          text: Z(
            `✓ 竿线搭配很舒服（竿护 ${rodKg.toFixed(1)}kg · 线承 ${lineKg}kg）`,
            `✓ Balanced rig (Rod ${rodKg.toFixed(1)}kg · Line ${lineKg}kg)`
          )
        };
      }

      return { steps, health };
    }

    function renderHeaderBar(spotLabel, modeLabel, coinTxt) {
      return [
        h('div', { class: 'arm-title-wrap' },
          h('h2', {}, Z('🎣 渔具中心', '🎣 Tackle Hub')),
          h('span', { class: 'arm-spot-meta' }, Z(
            `当前钓位：${spotLabel}${modeLabel ? ` · 手持 ${modeLabel}` : ''}`,
            `Spot: ${spotLabel}${modeLabel ? ` · ${modeLabel}` : ''}`
          ))),
        h('div', { class: 'arm-head-right' },
          h('button', {
            type: 'button',
            class: 'arm-tour-btn',
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              sfx.click && sfx.click();
              startArmoryTour();
            }
          }, Z('📖 配装指引', '📖 Rig Tour')),
          renderSlimAccentPicker(h, zh),
          h('div', { class: 'arm-wallet' },
            h('span', {}, Z('金币', 'Coins')),
            h('b', {}, `🪙 ${coinTxt}`)))
      ];
    }

    function renderTopCapsules() {
      return h('div', { class: 'arm-top-capsules' },
        h('div', { class: 'arm-methods-group' },
          h('span', { class: 'arm-methods-lbl' }, Z('钓法：', 'Method:')),
          h('div', { class: 'arm-method-pills', role: 'tablist' },
            METHOD_KEYS.map((mk) => {
              const isCur = mk === targetMode;
              const isLive = mk === game.modeId;
              return h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': isCur ? 'true' : 'false',
                class: `arm-mpill ${isCur ? 'on' : ''}`,
                'data-mk': mk,
                onclick: () => {
                  if (targetMode === mk) return;
                  sfx.click();
                  targetMode = mk;
                  cat = normalizeWorkbenchCategory(mk, cat);
                  featuredPreview = fallbackPreviewForState();
                  paint({ preserveScroll: true });
                  const btn = root.querySelector(`.arm-mpill[data-mk="${mk}"]`);
                  if (btn) springPop(btn, 0.94, 1.04);
                }
              },
              h('span', {}, `${METHOD_ICONS[mk] || ''} ${L(MODES[mk])}`),
              isLive ? h('span', { class: 'arm-mpill-live' }, Z('手持', 'Live')) : null);
            }))),
        h('div', { class: 'arm-mode-capsule', role: 'tablist' },
          h('button', {
            type: 'button',
            class: `arm-maintab ${tab === 'mine' ? 'on' : ''}`,
            'data-arm-tab': 'mine',
            role: 'tab',
            'aria-selected': tab === 'mine' ? 'true' : 'false',
            onclick: () => {
              if (tab !== 'mine') {
                sfx.navTick && sfx.navTick();
                sfx.click();
                tab = 'mine';
                paint({ preserveScroll: true });
              }
            }
          }, Z('🎒 我的钓箱', '🎒 Tackle Box')),
          h('button', {
            type: 'button',
            class: `arm-maintab ${tab === 'shop' ? 'on shop-on' : ''}`,
            'data-arm-tab': 'shop',
            role: 'tab',
            'aria-selected': tab === 'shop' ? 'true' : 'false',
            onclick: () => {
              if (tab !== 'shop') {
                sfx.navTick && sfx.navTick();
                sfx.click();
                tab = 'shop';
                paint({ preserveScroll: true });
              }
            }
          }, Z('🏪 渔具商店', '🏪 Tackle Shop'))));
    }

    function renderRigFlowStrip() {
      const { steps, health } = getRigSummary(targetMode);
      const chainNodes = steps.map((st) => {
        const isActive = cat === st.cat;
        return h('button', {
          type: 'button',
          class: `arm-rig-card ${st.pastel} ${isActive ? 'active' : ''}`,
          'data-rig-step': st.key,
          onclick: () => {
            sfx.click();
            cat = st.cat;
            featuredPreview = fallbackPreviewForState();
            pendingBounceStep = st.key;
            paint({ preserveScroll: true });
          }
        },
        h('div', { class: 'arm-rc-step' },
          h('span', {}, st.stepLbl),
          h('span', { class: 'arm-rc-edit' }, isActive ? Z('查看中', 'Viewing') : Z('换装 ›', 'Open ›'))),
        h('div', { class: 'arm-rc-main' }, st.main),
        h('div', { class: 'arm-rc-sub' }, st.sub));
      });

      const healthEl = h(health.jumpCat ? 'button' : 'div', {
        type: health.jumpCat ? 'button' : undefined,
        class: `arm-health-pill ${health.tone} ${health.jumpCat ? 'clickable' : ''}`,
        onclick: health.jumpCat ? () => {
          sfx.click();
          cat = health.jumpCat;
          featuredPreview = fallbackPreviewForState();
          pendingBounceStep = health.bounceKey;
          paint({ preserveScroll: true });
        } : undefined
      }, health.text);

      return h('div', { class: 'arm-rig-panel' },
        h('div', { class: 'arm-rig-top' },
          h('div', { class: 'arm-rig-heading' },
            h('span', {}, Z(`✨ 一线到底 · ${L(MODES[targetMode])}装配链路`, `✨ Visual Rig Flow · ${L(MODES[targetMode])}`)),
            h('span', { class: 'arm-rig-hint' }, Z('点任意环节切换分类并同步展台', 'Tap any step to focus & preview'))),
          healthEl),
        h('div', { class: 'arm-rig-chain' }, chainNodes));
    }

    function renderCategoryPills() {
      const cats = categoriesForMode(targetMode);
      return h('div', { class: 'arm-cats', role: 'tablist' }, cats.map(([cKey, zhLbl, enLbl]) => {
        const isOn = cat === cKey;
        return h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': isOn ? 'true' : 'false',
          class: `arm-cat ${isOn ? 'on' : ''}`,
          'data-arm-cat': cKey,
          onclick: () => {
            if (cat === cKey) return;
            sfx.click();
            cat = cKey;
            featuredPreview = fallbackPreviewForState();
            paint({ preserveScroll: true });
          }
        }, Z(zhLbl, enLbl));
      }));
    }

    function renderRodsSection(box) {
      const modesToShow = [targetMode];
      box.append(h('div', { class: 'arm-sec' },
        h('h3', {}, Z(`🎣 ① ${L(MODES[targetMode])}鱼竿（竿长与硬度调性）`, `🎣 ① ${L(MODES[targetMode])} Rods (Length & Power)`)),
        tab === 'mine'
          ? h('button', { class: 'arm-jump', onclick: () => { sfx.click(); tab = 'shop'; cat = 'rods'; paint(); } }, Z('🏪 去小铺挑新竿/备用竿 →', '🏪 Buy new or spare rods →'))
          : h('small', {}, Z('买下的鱼竿永久入库；若硬拔巨物断竿会消耗一支同硬度竿，建议常备替补竿', 'Keep spare rods against monster break-offs'))));

      for (const mk of modesToShow) {
        const g = GEAR[mk];
        if (!g) continue;
        const spotId = (game.spotDef && game.spotDef.id) || 'reservoir';
        const base = (tackleFor(spotId, mk) || {}).rod || { length: g.lens[1] || g.lens[0], stiffness: 1 };
        const pk = (profile.gear && profile.gear[mk]) || {};
        const curLen = pk.len || base.length;
        const curPow = pk.power || rodPowerNear(mk, base.stiffness || 1).id;

        const curPowObj = g.powers.find((rw) => rw.id === curPow) || rodPowerNear(mk, base.stiffness || 1) || g.powers[0];

        if (mk === 'tai') {
          box.append(
            h('div', { class: 'sec' }, `${L(MODES[mk])} · ${Z('五尺段高定名竿货架（竹金 3.6m · 墨玉 4.5m · 鹤银 5.4m · 秋红 6.3m · 夜蓝 7.2m）', 'Tai Master Couture Pole Shelf (3.6m – 7.2m)')}`),
            h('div', { class: 'arm-card-grid', style: { marginBottom: '10px' } }, g.lens.map((len) => {
              const onLen = Math.abs(len - curLen) < 0.02;
              const fMeta = TAI_COUTURE_FINISH[len.toFixed(1)] || {};
              const lenPreview = buildRodPreview(mk, base, len, curPowObj);
              return renderGearCard({
                preview: lenPreview,
                active: onLen,
                title: Z(fMeta.zh || `${len.toFixed(1)}m 台钓竿`, fMeta.en || `${len.toFixed(1)}m Tai Pole`),
                badges: [onLen ? h('span', { class: 'arm-pill-tag' }, Z('当前尺段', 'Selected')) : null],
                summary: Z(fMeta.subZh || '', fMeta.subEn || ''),
                metrics: [
                  { label: Z('尺段', 'Length'), value: `${len.toFixed(1)} m` },
                  { label: Z('配调', 'Action'), value: L(curPowObj) }
                ],
                price: h('span', { class: 'price' }, Z('全尺段自由切换', 'Included Lengths')),
                action: h('button', {
                  class: `btn ${onLen ? '' : 'jade'}`,
                  disabled: onLen,
                  onclick: () => {
                    sfx.click();
                    setGear(mk, { len });
                    if (mk === game.modeId) refreshLiveRigIfSafe();
                    pendingBounceStep = 'rods';
                    featuredPreview = lenPreview;
                    paint();
                  }
                }, onLen ? Z('在用尺段', 'Active') : Z('选此尺段', 'Select'))
              });
            }))
          );
          box.append(h('div', { class: 'sec' }, `${L(MODES[mk])} · ${Z('竿身调性（决定护线缓冲与回鱼速度）', 'Blank Action & Power')}`));
        } else {
          box.append(
            h('div', { class: 'sec' }, `${L(MODES[mk])} · ${Z('竿长一键切换（短竿频快近岸 · 长竿远投守大物）', 'Select Rod Length')}`),
            h('div', { class: 'arm-len-bar', style: { marginBottom: '6px' } }, g.lens.map((len) => {
              const lenPreview = buildRodPreview(mk, base, len, curPowObj);
              return h('button', bindPreview({
                type: 'button',
                class: Math.abs(len - curLen) < 0.02 ? 'on' : '',
                onclick: () => {
                  sfx.click();
                  setGear(mk, { len });
                  if (mk === game.modeId) refreshLiveRigIfSafe();
                  pendingBounceStep = 'rods';
                  featuredPreview = lenPreview;
                  paint({ preserveScroll: true });
                }
              }, lenPreview), `${len.toFixed(len < 1 ? 2 : 1)} m`);
            }))
          );
        }

        const list = tab === 'mine'
          ? g.powers.filter((rw) => isDev || ownsRod(mk, rw.id) || rw.id === curPow)
          : g.powers;

        box.append(h('div', { class: 'arm-card-grid' }, list.map((rw) => {
          const count = isDev ? 9 : ((profile.rods && profile.rods[`${mk}:${rw.id}`]) || (ownsRod(mk, rw.id) ? 1 : 0));
          const owned = count > 0;
          const inHand = curPow === rw.id && owned;
          const ratedKg = rodRatingFor(mk, rw.id).toFixed(1);
          const preview = buildRodPreview(mk, base, curLen, rw);
          return renderGearCard({
            preview,
            active: inHand,
            title: L(rw),
            badges: [
              inHand ? h('span', { class: 'arm-pill-tag' }, Z('装备中', 'Equipped')) : null,
              !owned ? h('span', { class: 'arm-pill-tag warn' }, Z('未拥有', 'Unowned')) : null
            ],
            summary: Z(
              `${L(rw)} 调性更直观，长度 ${curLen.toFixed(curLen < 1 ? 2 : 1)}m 的竿身、导环与握把比例已同步到上方橱窗。`,
              `${L(rw)} action with a ${curLen.toFixed(curLen < 1 ? 2 : 1)}m build shown in the preview showroom.`
            ),
            metrics: [
              { label: Z('护竿承重', 'Safe Load'), value: `${ratedKg} kg` },
              { label: Z('库存', 'Stock'), value: `×${owned ? (isDev ? '∞' : count) : 0}` }
            ],
            price: tab === 'mine'
              ? h('span', { class: 'price' }, owned ? Z(`持有 ×${isDev ? '∞' : count}`, `Owned ×${isDev ? '∞' : count}`) : Z('已损毁', 'Lost'))
              : h('span', { class: 'price' }, `${fmt(rw.price)} ${Z('金币', 'coins')}`),
            action: tab === 'mine'
              ? (owned
                ? h('button', {
                  class: `btn ${inHand ? '' : 'jade'}`,
                  disabled: inHand,
                  onclick: () => {
                    sfx.click();
                    setGear(mk, { power: rw.id });
                    if (mk === game.modeId) refreshLiveRigIfSafe();
                    pendingBounceStep = 'rods';
                    featuredPreview = preview;
                    paint();
                  }
                }, inHand ? Z('当前在用', 'In Hand') : Z('换上此竿', 'Equip'))
                : h('button', { class: 'btn seal', onclick: () => { sfx.click(); tab = 'shop'; cat = 'rods'; featuredPreview = preview; paint(); } }, Z('去补买', 'Buy')))
              : h('button', {
                class: 'btn seal',
                onclick: () => {
                  if (isDev) {
                    profile.rods = profile.rods || {};
                    profile.rods[`${mk}:${rw.id}`] = (profile.rods[`${mk}:${rw.id}`] || 1) + 1;
                    setGear(mk, { power: rw.id });
                    sfx.coin && sfx.coin();
                  } else if (!buyRod(mk, rw.id)) {
                    sfx.wrong && sfx.wrong();
                    ui.toast(Z('金币不足。', 'Not enough coins.'));
                    return;
                  } else {
                    setGear(mk, { power: rw.id });
                    sfx.coin && sfx.coin();
                  }
                  if (mk === game.modeId) refreshLiveRigIfSafe();
                  pendingBounceStep = 'rods';
                  featuredPreview = preview;
                  paint();
                }
              }, owned ? Z('再买一支备用', 'Buy Spare') : Z('购买并装上', 'Buy & Equip'))
          });
        })));
      }
    }

    function renderLinesAndReelsSection(box) {
      box.append(h('div', { class: 'arm-sec' },
        h('h3', {}, Z(`⚙️ ② ${L(MODES[targetMode])}渔轮与主线`, `⚙️ ② ${L(MODES[targetMode])} Reels & Main Lines`)),
        tab === 'mine'
          ? h('button', { class: 'arm-jump', onclick: () => { sfx.click(); tab = 'shop'; cat = 'lines'; paint(); } }, Z('🏪 去小铺解锁更强主线 →', '🏪 Unlock stronger lines →'))
          : h('small', {}, Z('细线隐蔽性高更易连竿咬口；粗主线抗大鱼冲击，注意别超过鱼竿承重上限', 'Thin line draws more bites; match line strength to your rod rating'))));

      const reelSpotId = (game.spotDef && game.spotDef.id) || 'coast';
      const curReel = ((profile.reelPref || {})[reelSpotId]) || 'spin';
      const curLine = lineFor(targetMode) || LINES[0];

      if (targetMode === 'lure') {
        box.append(
          h('div', { class: 'sec' }, Z('路亚旗舰双轮切换（2500 型冷锻纺车轮 · 低重心 DC 水滴轮）', 'Flagship Lure Reels (2500 Spinning · Low-Profile DC Baitcaster)')),
          h('div', { class: 'arm-card-grid', style: { marginBottom: '10px' } },
            ['spin', 'bait'].map((rk) => {
              const rkDef = REEL_KINDS[rk];
              const on = curReel === rk;
              const preview = buildReelPreview(targetMode, curLine, rk, 'reel');
              return renderGearCard({
                preview,
                active: on,
                title: L(rkDef),
                badges: [on ? h('span', { class: 'arm-pill-tag' }, Z('路亚使用中', 'Active')) : null],
                summary: L(rkDef, 'noteZh', 'noteEn'),
                metrics: [
                  { label: Z('轮型', 'Type'), value: rk === 'spin' ? Z('2500 纺车轮', '2500 Spin') : Z('DC 水滴轮', 'DC Baitcast') },
                  { label: Z('手感', 'Feel'), value: rk === 'spin' ? Z('顺滑抛投', 'Easy casting') : Z('精准刹车', 'Brake control') }
                ],
                price: h('span', { class: 'price' }, rk === 'spin' ? Z('顺滑易抛投', 'Easy casting') : Z('精准控饵防炸线', 'Precision brake')),
                action: h('button', {
                  class: `btn ${on ? '' : 'jade'}`,
                  disabled: on,
                  onclick: () => {
                    sfx.click();
                    profile.reelPref = { ...(profile.reelPref || {}), [reelSpotId]: rk };
                    save();
                    if (game.modeId === 'lure') refreshLiveRigIfSafe();
                    pendingBounceStep = 'lines';
                    featuredPreview = preview;
                    paint();
                  }
                }, on ? Z('使用中', 'Equipped') : Z('切换此轮', 'Select'))
              });
            })));
      } else if (targetMode === 'sea' || targetMode === 'fly' || targetMode === 'ice') {
        const specReel = targetMode === 'sea'
          ? {
            rk: 'conv',
            zh: 'CNC 窄杯深海慢摇鼓轮',
            en: 'CNC Narrow-Spool Jigging Drum',
            subZh: '整块铝合金一体切削机身，窄杯精密排线，直面蓝鳍与大石斑暴力深冲。',
            subEn: 'One-piece machined billet frame with narrow spool for heavy pelagic runs.',
            m1: Z('窄杯鼓轮', 'Jigging Drum'),
            m2: Z('星型高锁泄力', 'Star Drag')
          }
          : targetMode === 'fly'
            ? {
              rk: 'fly',
              zh: 'CNC 大轴心溪流飞蝇轮',
              en: 'CNC Large-Arbor Fly Reel',
              subZh: '6061-T6 镂空轻量化铝合金线杯，内置密封顺滑中轴泄力护细子线。',
              subEn: 'Ported 6061-T6 bar-stock cage with sealed center drag for fine tippets.',
              m1: Z('大轴心飞轮', 'Large Arbor'),
              m2: Z('密封中轴刹', 'Sealed Drag')
            }
            : {
              rk: 'inline',
              zh: '高精直落前打冰钓轮',
              en: 'Inline Free-Fall Ice Reel',
              subZh: '零捻线直落出线结构 + 一键快落扳机，精准直达冰下深层鱼群。',
              subEn: 'Zero-twist inline spool with instant free-fall drop trigger.',
              m1: Z('直落冰钓轮', 'Inline Spool'),
              m2: Z('一键快落杆', 'Drop Trigger')
            };
        const specPreview = buildReelPreview(targetMode, curLine, specReel.rk, 'reel');
        box.append(
          h('div', { class: 'sec' }, Z(`${L(MODES[targetMode])}专属旗舰渔轮`, `${L(MODES[targetMode])} Dedicated Flagship Reel`)),
          h('div', { class: 'arm-card-grid', style: { marginBottom: '10px' } },
            renderGearCard({
              preview: specPreview,
              active: true,
              title: Z(specReel.zh, specReel.en),
              badges: [h('span', { class: 'arm-pill-tag' }, Z('标配实装', 'Equipped'))],
              summary: Z(specReel.subZh, specReel.subEn),
              metrics: [
                { label: Z('结构', 'Frame'), value: specReel.m1 },
                { label: Z('制动', 'Brake'), value: specReel.m2 }
              ],
              price: h('span', { class: 'price' }, Z('专属旗舰标配', 'Standard Flagship')),
              action: h('button', {
                class: 'btn',
                onclick: () => {
                  sfx.click();
                  featuredPreview = specPreview;
                  applyFeaturedPreview(specPreview);
                }
              }, Z('鉴赏精拍', 'Inspect'))
            })));
      }

      if (tab === 'mine' && targetMode !== 'tai') {
        const curDragFrac = Math.round(((profile.drag && profile.drag[targetMode]) || 0.55) * 100);
        const dragLabel = h('b', {}, `${curDragFrac}%`);
        const dragRange = h('input', {
          type: 'range',
          min: 20,
          max: 85,
          step: 5,
          value: curDragFrac,
          oninput: (e) => {
            const f = (+e.target.value) / 100;
            profile.drag = { ...(profile.drag || {}), [targetMode]: f };
            dragLabel.textContent = `${Math.round(f * 100)}%`;
            syncRangeFill(e.target);
            save();
          }
        });
        syncRangeFill(dragRange);
        box.append(h('div', { class: 'arm-slider-row' },
          h('span', {}, Z(`${L(MODES[targetMode])} 默认泄力预设（出线护线阈值）：`, `${L(MODES[targetMode])} Drag Preset:`)),
          dragRange,
          dragLabel));
      }

      const g = GEAR[targetMode] || GEAR.tai;
      const spotId = (game.spotDef && game.spotDef.id) || 'reservoir';
      const base = (tackleFor(spotId, targetMode) || {}).rod || { length: g.lens[1] || g.lens[0], stiffness: 1 };
      const pk = (profile.gear && profile.gear[targetMode]) || {};
      const curPowId = pk.power || rodPowerNear(targetMode, base.stiffness || 1).id;
      const rodKg = rodRatingFor(targetMode, curPowId);

      const linesList = tab === 'mine' ? LINES.filter((l) => isDev || profile.lines[l.id]) : LINES;
      box.append(h('div', { class: 'sec' }, Z('六阶严选主线线盘（0.6号原丝尼龙 → 20号深海重型 PE12）', 'Six-Tier Retail Line Spools (0.6 Nylon -> #20 Offshore PE12)')));

      box.append(h('div', { class: 'arm-card-grid' }, linesList.map((l) => {
        const owned = isDev || !!profile.lines[l.id];
        const using = curLine && curLine.id === l.id;
        const matchOk = l.breakKg <= rodKg * 1.12 && l.breakKg >= rodKg * 0.42;
        const overRod = l.breakKg > rodKg * 1.12;
        const preview = buildReelPreview(targetMode, l, targetMode === 'lure' ? curReel : activeReelKind(targetMode), 'line');
        return renderGearCard({
          preview,
          active: using,
          title: L(l),
          badges: [
            using ? h('span', { class: 'arm-pill-tag' }, Z('已装上', 'Equipped')) : null,
            !using && matchOk ? h('span', { class: 'arm-pill-tag' }, Z('配当前竿舒服', 'Good Match')) : null,
            overRod ? h('span', { class: 'arm-pill-tag warn' }, Z('比当前竿硬', 'Exceeds Rod')) : null
          ],
          summary: Z(
            `线径 ${lineDiameter(l.id).toFixed(2)}mm，直接飞鱼 ≤ ${liftKgFor(targetMode, l.breakKg).toFixed(1)}kg。`,
            `${lineDiameter(l.id).toFixed(2)}mm diameter with swing lift ≤ ${liftKgFor(targetMode, l.breakKg).toFixed(1)}kg.`
          ),
          metrics: [
            { label: Z('承重', 'Break'), value: `${l.breakKg} kg` },
            { label: Z('隐蔽', 'Stealth'), value: `${Math.round(l.stealth * 100)}%` }
          ],
          price: h('span', { class: 'price' }, owned ? Z('已拥有', 'Owned') : `${fmt(l.price)} ${Z('金币', 'coins')}`),
          action: owned
            ? h('button', {
              class: `btn ${using ? '' : 'jade'}`,
              disabled: using,
              onclick: () => {
                sfx.click();
                profile.line[targetMode] = l.id;
                save();
                if (targetMode === game.modeId) refreshLiveRigIfSafe();
                pendingBounceStep = 'lines';
                featuredPreview = preview;
                paint();
              }
            }, using ? Z('正在使用', 'Equipped') : Z(`装到${L(MODES[targetMode])}`, 'Equip'))
            : h('button', {
              class: 'btn seal',
              onclick: () => spendCoins(l.price, () => {
                profile.lines[l.id] = true;
                profile.line[targetMode] = l.id;
                if (targetMode === game.modeId) refreshLiveRigIfSafe();
                pendingBounceStep = 'lines';
                featuredPreview = preview;
                paint();
              })
            }, Z('购买并装上', 'Buy & Equip'))
        });
      })));
    }

    function renderHooksAndFloatSection(box) {
      const g = GEAR[targetMode] || GEAR.tai;
      const hk = hookFor(targetMode);
      box.append(
        h('div', { class: 'arm-sec' },
          h('h3', {}, Z(`🪝 ③ ${L(MODES[targetMode])}鱼钩与清透水柱调漂台`, `🪝 ③ ${L(MODES[targetMode])} Hooks & Crystal Water Float Bench`)),
          h('small', {}, Z('全号数鱼钩免费换绑；台钓配有一键傻瓜调漂预设与水下双饵实时状态预览', 'All hook sizes free; one-click float presets & live underwater bait preview'))),
        h('div', { class: 'sec' }, `${L(MODES[targetMode])} · ${Z('鱼钩号数（小钩适口好 · 大钩抗巨物防拉直）', 'Hook Size')}`),
        h('div', { class: 'arm-card-grid' }, g.hooks.map((x) => {
          const on = hk.id === x.id;
          const preview = buildHookPreview(targetMode, x);
          return renderGearCard({
            preview,
            active: on,
            title: L(x),
            badges: [on ? h('span', { class: 'arm-pill-tag' }, Z('当前钩号', 'Active')) : null],
            summary: x.sabiki
              ? Z('六本闪光串钩，专门把小饵鱼高效收进活饵桶。', 'Six-hook sabiki rig tuned for efficiently loading your live-bait bucket.')
              : Z(`适钓体重 ${x.min < 0.05 ? '0.02' : x.min} – ${x.max} kg，钩门与钩尖结构已同步进上方橱窗。`, `Targets ${x.min < 0.05 ? '0.02' : x.min}–${x.max} kg and syncs its hook profile to the showroom.`),
            metrics: [
              { label: Z('最小鱼重', 'Min Fish'), value: `${x.min < 0.05 ? '0.02' : x.min} kg` },
              { label: Z('最大鱼重', 'Max Fish'), value: `${x.max} kg` }
            ],
            price: h('span', { class: 'price' }, Z('装备箱免费常备', 'Standard')),
            action: h('button', {
              class: `btn ${on ? '' : 'jade'}`,
              disabled: on,
              onclick: () => {
                sfx.click();
                setGear(targetMode, { hook: x.id });
                if (targetMode === game.modeId) refreshLiveRigIfSafe();
                pendingBounceStep = 'rig';
                featuredPreview = preview;
                paint();
              }
            }, on ? Z('已绑好', 'Tied On') : Z('换此号钩', 'Tie On'))
          });
        })));

      if (targetMode === 'sea') {
        const curTop = profile.seaTopLure === 'pencil' ? 'pencil' : 'popper';
        const seaJigDef = LURES.find((x) => x.id === 'jig') || { id: 'jig', zh: '铁板', en: 'Metal jig', g: 40 };
        const jigPreview = buildLurePreview(seaJigDef, 'lure', 'sea');
        box.append(
          h('div', { class: 'sec' }, Z('海钓水面波爬 / 全息铅笔 & 深海慢摇铁板', 'Offshore Topwater Plugs & Slow-Pitch Metal Jig')),
          h('div', { class: 'arm-card-grid' },
            ...[
              { id: 'popper', zh: '16cm 撞水巨物波爬', en: '16cm Chugger Popper', subZh: '凹杯炸水巨响，沸腾饵球区专诱蓝鳍金枪与鲣鱼。', subEn: 'Deep concave cup throws loud spray over boiling tuna schools.' },
              { id: 'pencil', zh: '19cm 沙丁全息铅笔', en: '19cm Sardine Pencil', subZh: '修长流线之字走狗泳姿，专克外礁黄条鰤与旗鱼。', subEn: 'Slender walk-the-dog stickbait built for amberjack and marlin.' }
            ].map((sp) => {
              const onTop = curTop === sp.id;
              const topPreview = buildLurePreview({ id: sp.id, zh: sp.zh, en: sp.en }, 'lure', 'sea');
              return renderGearCard({
                preview: topPreview,
                active: onTop,
                title: Z(sp.zh, sp.en),
                badges: [onTop ? h('span', { class: 'arm-pill-tag' }, Z('水面备饵', 'Standby')) : null],
                summary: Z(sp.subZh, sp.subEn),
                metrics: [
                  { label: Z('泳层', 'Layer'), value: Z('海面沸水区', 'Surface Boil') },
                  { label: Z('钩组', 'Trebles'), value: '#2/0 Tin' }
                ],
                price: h('span', { class: 'price' }, Z('船钓常备', 'Boat Ready')),
                action: h('button', {
                  class: `btn ${onTop ? '' : 'jade'}`,
                  disabled: onTop,
                  onclick: () => {
                    sfx.click();
                    profile.seaTopLure = sp.id;
                    save();
                    if (game.modeId === 'sea') refreshLiveRigIfSafe();
                    pendingBounceStep = 'rig';
                    featuredPreview = topPreview;
                    paint();
                  }
                }, onTop ? Z('已备水面竿', 'Equipped') : Z('换水面饵', 'Select'))
              });
            }),
            renderGearCard({
              preview: jigPreview,
              active: true,
              title: Z('夜光斑马纹慢摇铁板', 'Luminous Zebra Slow-Pitch Jig'),
              badges: [h('span', { class: 'arm-pill-tag' }, Z('深层主力', 'Deep Core'))],
              summary: Z('150g 不对称落叶切面，自由飘落截杀深礁真鲷、石斑与带鱼。', '150g asymmetric slow-pitch leaf profile deadly on the flutter fall.'),
              metrics: [
                { label: Z('克重', 'Weight'), value: '150–180 g' },
                { label: Z('水深', 'Depth'), value: '22–95 m' }
              ],
              price: h('span', { class: 'price' }, Z('船钓标配', 'Standard')),
              action: h('button', {
                class: 'btn',
                onclick: () => {
                  sfx.click();
                  featuredPreview = jigPreview;
                  applyFeaturedPreview(jigPreview);
                }
              }, Z('鉴赏精拍', 'Inspect'))
            })));
        return;
      }

      if (targetMode !== 'tai') return;

      // Crystal Sky-Blue Water Column Float Tuning Bench
      const tn = profile.floatTune || (profile.floatTune = { tiao: 4, diao: 2 });
      const curSkin = FLOAT_SKINS.find((s) => s.id === (profile.settings.floatSkin || 'ry')) || FLOAT_SKINS[0];
      const hexC = (c, fb) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : fb);
      const cA = hexC(curSkin && curSkin.a, '#ff5242');
      const cB = hexC(curSkin && curSkin.b, '#ffd93b');
      const COLS = [cA, cA, '#1e293b', cB, cB, '#1e293b', cA, cA, '#1e293b', cB];
      const diff = tn.tiao - tn.diao;

      const drawFloatSvg = () => {
        const W = 276;
        const H = 248;
        const waterY = 74;
        const bedY = 216;
        const segH = 9.5;

        const drawCol = (cx, showBands, topLabel, isBaited) => {
          const tipTop = waterY - showBands * segH;
          const bodyTop = tipTop + 10 * segH;
          const bodyBot = bodyTop + 38;
          let gSvg = `<g transform="translate(${cx},0)">`;
          // Main line from rod tip above down into water
          const sinkerY = isBaited
            ? (diff >= 4 ? bedY - 5 : bedY - 28)
            : 176;
          gSvg += `<line x1="0" y1="6" x2="0" y2="${tipTop}" stroke="rgba(47,111,174,.38)" stroke-width="1" stroke-dasharray="2 2"/>`;
          gSvg += `<line x1="0" y1="${bodyBot}" x2="0" y2="${sinkerY}" stroke="rgba(35,88,138,.65)" stroke-width="1.2"/>`;

          // Float 10-band tail
          for (let i = 0; i < 10; i++) {
            gSvg += `<rect x="-3.5" y="${(tipTop + i * segH).toFixed(1)}" width="7" height="${segH}" rx="1.2" fill="${COLS[i]}" stroke="rgba(15,23,42,.35)" stroke-width=".45"/>`;
          }
          // Streamlined nano/balsa float body
          gSvg += `<path d="M-3.5 ${bodyTop.toFixed(1)} C -11 ${(bodyTop + 10).toFixed(1)}, -8 ${(bodyTop + 28).toFixed(1)}, 0 ${bodyBot.toFixed(1)} C 8 ${(bodyTop + 28).toFixed(1)}, 11 ${(bodyTop + 10).toFixed(1)}, 3.5 ${bodyTop.toFixed(1)} Z" fill="#fffdf8" stroke="#3b6e9c" stroke-width="1.2"/>`;
          gSvg += `<path d="M-5.5 ${(bodyTop + 14).toFixed(1)} Q 0 ${(bodyTop + 17).toFixed(1)} 5.5 ${(bodyTop + 14).toFixed(1)}" fill="none" stroke="${cA}" stroke-width="1.6"/>`;

          // Lead sinker (铅皮座)
          gSvg += `<rect x="-4" y="${sinkerY - 5}" width="8" height="10" rx="3" fill="#64748b" stroke="#334155" stroke-width=".9"/>`;

          // Twin sub-lines & hooks/baits
          if (!isBaited) {
            gSvg += `<path d="M0 ${sinkerY + 5} Q -9 ${sinkerY + 15} -8 ${sinkerY + 24}" fill="none" stroke="rgba(35,88,138,.65)" stroke-width="1"/>`;
            gSvg += `<path d="M0 ${sinkerY + 5} Q 9 ${sinkerY + 18} 8 ${sinkerY + 30}" fill="none" stroke="rgba(35,88,138,.65)" stroke-width="1"/>`;
            gSvg += `<circle cx="-8" cy="${sinkerY + 25}" r="2.2" fill="none" stroke="#475569" stroke-width="1.2"/>`;
            gSvg += `<circle cx="8" cy="${sinkerY + 31}" r="2.2" fill="none" stroke="#475569" stroke-width="1.2"/>`;
          } else if (diff <= 1) {
            // Sensitive: upper bait slightly suspended, lower bait lightly kissing lakebed
            const b1y = bedY - 10;
            const b2y = bedY - 3.5;
            gSvg += `<path d="M0 ${sinkerY + 5} Q -10 ${sinkerY + 13} -9 ${b1y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<path d="M0 ${sinkerY + 5} Q 10 ${sinkerY + 15} 9 ${b2y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<circle cx="-9" cy="${b1y}" r="4.5" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
            gSvg += `<circle cx="9" cy="${b2y}" r="4.5" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
          } else if (diff >= 4) {
            // Heavy / Running lead: lead & both baits resting firmly on lakebed
            const b1y = bedY - 3.5;
            const b2y = bedY - 3.5;
            gSvg += `<path d="M0 ${sinkerY + 4} Q -11 ${bedY - 2} -14 ${b1y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<path d="M0 ${sinkerY + 4} Q 11 ${bedY - 2} 14 ${b2y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<circle cx="-14" cy="${b1y}" r="4.6" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
            gSvg += `<circle cx="14" cy="${b2y}" r="4.6" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
          } else {
            // Balanced: one touching, one resting
            const b1y = bedY - 5;
            const b2y = bedY - 3.2;
            gSvg += `<path d="M0 ${sinkerY + 5} Q -9 ${sinkerY + 15} -10 ${b1y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<path d="M0 ${sinkerY + 5} Q 12 ${sinkerY + 18} 12 ${b2y}" fill="none" stroke="rgba(35,88,138,.7)" stroke-width="1"/>`;
            gSvg += `<circle cx="-10" cy="${b1y}" r="4.5" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
            gSvg += `<circle cx="12" cy="${b2y}" r="4.5" fill="#f59e0b" stroke="#b45309" stroke-width="1"/>`;
          }

          // Waterline meniscus glow ring around float tip
          gSvg += `<ellipse cx="0" cy="${waterY}" rx="14" ry="2.6" fill="rgba(255,255,255,.72)"/>`;
          gSvg += `<text x="0" y="238" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1d3a50">${topLabel}</text>`;
          gSvg += '</g>';
          return gSvg;
        };

        return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
          <defs>
            <linearGradient id="armSkyAir" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#f5fbff"/>
              <stop offset="100%" stop-color="#e1f2ff"/>
            </linearGradient>
            <linearGradient id="armWaterCol" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#b5e2ff" stop-opacity="0.78"/>
              <stop offset="55%" stop-color="#7ec4f2" stop-opacity="0.82"/>
              <stop offset="100%" stop-color="#53a4dc" stop-opacity="0.88"/>
            </linearGradient>
            <linearGradient id="armSandBed" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#f2dfc1"/>
              <stop offset="100%" stop-color="#dfc396"/>
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="${W}" height="${waterY}" fill="url(#armSkyAir)"/>
          <rect x="0" y="${waterY}" width="${W}" height="${bedY - waterY}" fill="url(#armWaterCol)"/>
          <polygon points="34,${waterY} 72,${waterY} 102,${bedY} 48,${bedY}" fill="rgba(255,255,255,.16)"/>
          <polygon points="165,${waterY} 198,${waterY} 226,${bedY} 182,${bedY}" fill="rgba(255,255,255,.13)"/>
          <rect x="0" y="${bedY}" width="${W}" height="${H - bedY}" fill="url(#armSandBed)"/>
          <line x1="0" y1="${bedY}" x2="${W}" y2="${bedY}" stroke="#c5a472" stroke-width="1.4"/>
          <path d="M0 ${waterY} Q 35 ${waterY - 2.5} 70 ${waterY} T 140 ${waterY} T 210 ${waterY} T ${W} ${waterY}" fill="none" stroke="#ffffff" stroke-width="2.2"/>
          <path d="M0 ${waterY} Q 35 ${waterY - 2.5} 70 ${waterY} T 140 ${waterY} T 210 ${waterY} T ${W} ${waterY}" fill="none" stroke="#3988c9" stroke-width="1.2"/>
          <circle cx="136" cy="128" r="2.2" fill="rgba(255,255,255,.55)"/>
          <circle cx="142" cy="158" r="1.6" fill="rgba(255,255,255,.5)"/>
          <circle cx="133" cy="186" r="2.6" fill="rgba(255,255,255,.45)"/>
          <line x1="138" y1="14" x2="138" y2="${bedY - 6}" stroke="rgba(255,255,255,.45)" stroke-dasharray="3 3"/>
          ${drawCol(70, tn.tiao, Z(`空钩调 ${tn.tiao} 目`, `Empty: ${tn.tiao}`), false)}
          ${drawCol(206, tn.diao, Z(`挂饵钓 ${tn.diao} 目`, `Baited: ${tn.diao}`), true)}
        </svg>`;
      };

      const activePresetId = diff <= 1 ? 'sensitive' : diff >= 4 ? 'heavy' : 'balanced';
      const tuneNote = diff >= 4
        ? Z('⚓ 当前【偏钝 / 跑铅躺底】：双饵与铅坠稳稳贴底，小杂鱼拖不动，专抓鲤鱼、青鱼等稳重黑漂大口！', '⚓ Heavy Bottom: baits rest solidly on lakebed, filtering minnow pecks for big carp.')
        : diff <= 1
          ? Z('✨ 当前【极灵 / 轻触水底】：水线绷直，双饵轻吻水底，冬天轻口鲫鱼或翘嘴轻吸半口立刻顿漂！', '✨ Ultra-Sensitive: taut line & kissing baits give crisp drop signals on the lightest bites!')
          : Z('⚖️ 当前【灵钝适中 · 万金油】：下饵躺底、上饵轻触底，顿口与顶漂清晰稳健，全鱼种通杀！', '⚖️ Balanced Classic: one bait resting, one lightly touching — versatile for all species.');

      box.append(
        h('div', { class: 'sec' }, Z('35:1 严选孔雀羽日间立漂 & 光纤夜光立漂（一目一色漂尾切换）', 'True 35:1 Slender Peacock-Quill & Luminous Night Herabuna Floats')),
        h('div', { class: 'arm-card-grid', style: { marginBottom: '10px' } }, FLOAT_SKINS.map((s) => {
          const hex = (c) => '#' + c.toString(16).padStart(6, '0');
          const sw = h('span', { class: 'fskin' }, ...Array.from({ length: 6 }, (_, i) => h('i', { style: { background: hex(i % 2 ? s.b : s.a) } })));
          const on = (profile.settings.floatSkin || 'ry') === s.id;
          const isNight = s.id === 'rg' || s.id === 'rb';
          const floatPreview = buildFloatPreview(s);
          return renderGearCard({
            preview: floatPreview,
            active: on,
            title: L(s),
            badges: [
              sw,
              on ? h('span', { class: 'arm-pill-tag' }, Z('当前立漂', 'Equipped')) : null
            ],
            summary: isNight
              ? Z('35:1 纳米漂身配柔光光纤尾，黄昏夜钓顿口一目了然。', '35:1 nano spindle with fiber-optic antenna for crisp night bites.')
              : Z('35:1 天然去壳孔雀羽漂身，轻灵吃水，日间清波顿感干脆。', '35:1 stripped peacock-quill body for crisp daytime bite signals.'),
            metrics: [
              { label: Z('材质', 'Body'), value: isNight ? Z('纳米夜光', 'Nano Lume') : Z('孔雀羽', 'Peacock') },
              { label: Z('细长比', 'Ratio'), value: '35 : 1' }
            ],
            price: h('span', { class: 'price' }, isNight ? Z('夜钓高辨识', 'Night Vis') : Z('日间高灵敏', 'Day Finesse')),
            action: h('button', {
              class: `btn ${on ? '' : 'jade'}`,
              disabled: on,
              onclick: () => {
                sfx.click();
                profile.settings.floatSkin = s.id;
                save();
                if (game.modeId === 'tai') refreshLiveRigIfSafe();
                featuredPreview = floatPreview;
                paint();
              }
            }, on ? Z('使用中', 'Equipped') : Z('换此浮漂', 'Equip'))
          });
        })),
        h('div', { class: 'sec' }, Z('清透天空蓝水柱可视化调漂台（台钓核心）', 'Crystal Sky-Blue Water Float Tuning Bench')),
        h('div', { class: 'arm-tune-card' },
          h('div', { class: 'arm-tune-presets' }, FLOAT_PRESETS.map((pr) => {
            const isOn = activePresetId === pr.id;
            return h('button', {
              type: 'button',
              class: `arm-preset-pill ${isOn ? 'on' : ''}`,
              'data-float-preset': pr.id,
              onclick: () => {
                sfx.click();
                tn.tiao = pr.tiao;
                tn.diao = pr.diao;
                save();
                refreshLiveRigIfSafe();
                pendingBouncePreset = pr.id;
                pendingBounceStep = 'rig';
                paint();
              }
            },
            h('b', {}, Z(pr.zh, pr.en)),
            h('span', {}, Z(pr.tipZh, pr.tipEn)));
          })),
          h('div', { class: 'arm-tune-wrap' },
            h('div', { class: 'arm-tune-svg', html: drawFloatSvg() }),
            h('div', { class: 'arm-tune-controls' },
              h('div', { class: 'arm-slider-row' },
                h('span', {}, Z('✂️ 修剪铅皮（空钩调目）：', '✂️ Trim Lead (Set):')),
                h('div', { class: 'arm-stepper' },
                  h('button', { type: 'button', class: 'btn sm', onclick: () => { sfx.click(); tn.tiao = Math.max(1, tn.tiao - 1); save(); refreshLiveRigIfSafe(); pendingBounceStep = 'rig'; paint(); } }, '−'),
                  h('b', {}, `${tn.tiao} ${Z('目', 'bands')}`),
                  h('button', { type: 'button', class: 'btn sm', onclick: () => { sfx.click(); tn.tiao = Math.min(8, tn.tiao + 1); save(); refreshLiveRigIfSafe(); pendingBounceStep = 'rig'; paint(); } }, '+'))),
              h('div', { class: 'arm-slider-row' },
                h('span', {}, Z('↕️ 上推浮漂（挂饵钓目）：', '↕️ Slide Float (Fish):')),
                h('div', { class: 'arm-stepper' },
                  h('button', { type: 'button', class: 'btn sm', onclick: () => { sfx.click(); tn.diao = Math.max(0, tn.diao - 1); save(); refreshLiveRigIfSafe(); pendingBounceStep = 'rig'; paint(); } }, '−'),
                  h('b', {}, `${tn.diao} ${Z('目', 'bands')}`),
                  h('button', { type: 'button', class: 'btn sm', onclick: () => { sfx.click(); tn.diao = Math.min(6, tn.diao + 1); save(); refreshLiveRigIfSafe(); pendingBounceStep = 'rig'; paint(); } }, '+'))),
              h('div', { class: 'arm-tune-badge' }, tuneNote)))));
    }

    function renderLuresAndFliesSection(box) {
      box.append(h('div', { class: 'arm-sec' },
        h('h3', {}, targetMode === 'fly'
          ? Z('🪶 ③ 山溪飞蝇毛钩', '🪶 ③ Stream Flies')
          : targetMode === 'sea'
            ? Z('🐟 ③ 海钓拟饵与水面系', '🐟 ③ Sea Lures & Topwater')
            : Z('🐟 ③ 路亚拟饵', '🐟 ③ Lures')),
        tab === 'mine'
          ? h('button', { class: 'arm-jump', onclick: () => { sfx.click(); tab = 'shop'; cat = 'lures'; paint(); } }, Z('🏪 去小铺解锁全套拟饵与毛钩 →', '🏪 Buy more lures & flies →'))
          : h('small', {}, Z('配备加强交叉别针与竞技血槽红三本钩，不同泳层专攻对应掠食鱼', 'Fitted with cross-lock snaps & crimson strike-trigger trebles'))));

      if (targetMode !== 'fly') {
        const luresList = tab === 'mine' ? LURES.filter((l) => isDev || profile.lures[l.id]) : LURES;
        box.append(
          h('div', { class: 'arm-card-grid' }, luresList.map((b) => {
            const owned = isDev || !!profile.lures[b.id];
            const using = profile.lure === b.id;
            const layerNote = b.id === 'popper' ? Z('水面炸水激浪', 'Topwater chug') : b.id === 'minnow' ? Z('中上层抽停侧闪', 'Suspending jerkbait') : b.id === 'softbait' ? Z('防挂底跳底搜索', 'Weedless bottom hop') : Z('全泳层高频震颤远投', 'Long-cast vibration');
            const preview = buildLurePreview(b, 'lure');
            return renderGearCard({
              preview,
              active: using,
              title: L(b),
              badges: [using ? h('span', { class: 'arm-pill-tag' }, Z('已挂别针', 'Clipped')) : null],
              summary: `${b.g || 10}g · ${layerNote}`,
              metrics: [
                { label: Z('重量', 'Weight'), value: `${b.g || 10}g` },
                { label: Z('泳层', 'Swim Lane'), value: b.id === 'popper' ? Z('表层', 'Top') : b.id === 'softbait' ? Z('底层', 'Bottom') : Z('中层', 'Mid') }
              ],
              price: h('span', { class: 'price' }, owned ? Z('已拥有', 'Owned') : `${fmt(b.price)} ${Z('金币', 'coins')}`),
              action: owned
                ? h('button', {
                  class: `btn ${using ? '' : 'jade'}`,
                  disabled: using,
                  onclick: () => {
                    sfx.click();
                    profile.lure = b.id;
                    save();
                    if (game.modeId === 'lure' || game.modeId === 'sea') refreshLiveRigIfSafe();
                    pendingBounceStep = 'rig';
                    featuredPreview = preview;
                    paint();
                  }
                }, using ? Z('装备中', 'Equipped') : Z('挂上此饵', 'Equip'))
                : h('button', {
                  class: 'btn seal',
                  onclick: () => spendCoins(b.price, () => {
                    profile.lures[b.id] = true;
                    profile.lure = b.id;
                    if (game.modeId === 'lure' || game.modeId === 'sea') refreshLiveRigIfSafe();
                    pendingBounceStep = 'rig';
                    featuredPreview = preview;
                    paint();
                  })
                }, Z('购买并挂上', 'Buy & Equip'))
            });
          })));
      }

      if (tab === 'mine' && targetMode === 'sea') {
        const curTop = profile.seaTopLure === 'pencil' ? 'pencil' : 'popper';
        box.append(
          h('div', { class: 'arm-len-bar', style: { marginBottom: '8px' } },
            [['popper', Z('16cm 撞水巨物波爬（大水花诱金枪）', '16cm GT/Tuna Chugger Popper')],
             ['pencil', Z('19cm 沙丁全息铅笔（之字走狗诱黄条鰤）', '19cm Sardine Stickbait Pencil')]].map(([id, label]) =>
              h('button', {
                type: 'button',
                class: curTop === id ? 'on' : '',
                onclick: () => {
                  sfx.click();
                  profile.seaTopLure = id;
                  save();
                  if (game.modeId === 'sea') refreshLiveRigIfSafe();
                  pendingBounceStep = 'rig';
                  paint({ preserveScroll: true });
                }
              }, label))));
      }

      if (targetMode === 'fly') {
        const fliesList = tab === 'mine' ? FLIES.filter((f) => isDev || (profile.flies || {})[f.id]) : FLIES;
        const flyNotes = {
          dry: [Z('浮于溪面水膜，虹鳟/红点鲑破水吸食', 'Floats high on film for rising trout')],
          nymph: [Z('顺急流沉底漂流，褐鳟与大红点鲑主食', 'Drifts deep along riverbed stones')],
          streamer: [Z('模仿逃窜小鱼，专攻深潭大褐鳟与大马哈鱼', 'Imitates darting minnow for trophy salmonids')]
        };
        box.append(
          h('div', { class: 'arm-card-grid' }, fliesList.map((f) => {
            const owned = isDev || !!(profile.flies || {})[f.id];
            const using = (profile.fly || 'dry') === f.id;
            const preview = buildLurePreview(f, 'fly');
            return renderGearCard({
              preview,
              active: using,
              title: L(f),
              badges: [using ? h('span', { class: 'arm-pill-tag' }, Z('已绑毛钩', 'Tied')) : null],
              summary: (flyNotes[f.id] && flyNotes[f.id][0]) || '',
              metrics: [
                { label: Z('层位', 'Layer'), value: f.id === 'dry' ? Z('表层水膜', 'Surface film') : f.id === 'nymph' ? Z('贴底漂流', 'Near bottom') : Z('深潭追猎', 'Deep run') },
                { label: Z('材质', 'Material'), value: f.id === 'dry' ? Z('羽翅 / 鹿毛', 'Wing / hair') : f.id === 'nymph' ? Z('金头 / 配重', 'Bead / weight') : Z('飘带 / 亮丝', 'Feather / flash') }
              ],
              price: h('span', { class: 'price' }, owned ? Z('已拥有', 'Owned') : `${fmt(f.price)} ${Z('金币', 'coins')}`),
              action: owned
                ? h('button', {
                  class: `btn ${using ? '' : 'jade'}`,
                  disabled: using,
                  onclick: () => {
                    sfx.click();
                    profile.fly = f.id;
                    save();
                    if (game.modeId === 'fly') refreshLiveRigIfSafe();
                    pendingBounceStep = 'rig';
                    featuredPreview = preview;
                    paint();
                  }
                }, using ? Z('装备中', 'Equipped') : Z('换上毛钩', 'Equip'))
                : h('button', {
                  class: 'btn seal',
                  onclick: () => spendCoins(f.price, () => {
                    profile.flies = { ...(profile.flies || {}), [f.id]: true };
                    profile.fly = f.id;
                    if (game.modeId === 'fly') refreshLiveRigIfSafe();
                    pendingBounceStep = 'rig';
                    featuredPreview = preview;
                    paint();
                  })
                }, Z('购买并绑上', 'Buy & Tie'))
            });
          })));
      }
    }

    function renderBaitsAndBucketSection(box) {
      box.append(h('div', { class: 'arm-sec' },
        h('h3', {}, Z('🪱 ④ 自然饵料、增氧活饵桶与窝料补给', '🪱 ④ Baits, Live-Bait Bucket & Chum')),
        tab === 'mine'
          ? h('button', { class: 'arm-jump', onclick: () => { sfx.click(); tab = 'shop'; cat = 'baits'; paint(); } }, Z('🏪 去小铺买鲜活泥鳅/活虾/窝料 →', '🏪 Buy live bait, seafood & chum →'))
          : h('small', {}, Z('大饵引巨物：活泥鳅钓鳜鱼黑鱼，活竹荚鱼/沙丁鱼远海专钓金枪石斑', 'Live baitfish draw apex predators in fresh & offshore waters'))));
      const supportsNatural = targetMode !== 'lure' && targetMode !== 'fly';
      const baitSummary = (id) => (
        id === 'worm'
          ? Z('万能荤饵：鲫鲤黄颡鲶鱼通杀', 'Universal earthworm')
          : id === 'corn'
            ? Z('素饵之王：防小鱼闹窝专守大鲤大草', 'Sweetcorn for big carp & grass carp')
            : id === 'red'
              ? Z('高蛋白浓腥：冷水冬钓/臭水沟爆护神饵', 'High-protein bloodworm')
              : Z('雾化诱聚均衡，全水域通用搓饵', 'Balanced scented dough')
      );

      if (supportsNatural) {
        const baitsList = tab === 'mine' ? BAITS.filter((b) => isDev || profile.baits[b.id]) : BAITS;
        box.append(h('div', { class: 'arm-card-grid' }, baitsList.map((b) => {
          const owned = isDev || !!profile.baits[b.id];
          const using = !profile.liveBait && profile.bait === b.id;
          const summary = baitSummary(b.id);
          const preview = buildBaitPreview(b.id, L(b), { note: Z('真饵微距', 'Macro bait view'), detail: summary });
          return renderGearCard({
            preview,
            active: using,
            title: L(b),
            badges: [using ? h('span', { class: 'arm-pill-tag' }, Z('挂钩中', 'On Hook')) : null],
            summary,
            metrics: [
              { label: Z('类型', 'Type'), value: b.id === 'corn' ? Z('素饵', 'Plant') : Z('荤 / 腥饵', 'Protein') },
              { label: Z('模式', 'Mode'), value: Z('底层 / 台钓', 'Bottom / float') }
            ],
            price: h('span', { class: 'price' }, owned ? Z('无限常备', 'Owned') : `${fmt(b.price)} ${Z('金币', 'coins')}`),
            action: owned
              ? h('button', {
                class: `btn ${using ? '' : 'jade'}`,
                disabled: using,
                onclick: () => {
                  sfx.click();
                  profile.liveBait = null;
                  profile.bait = b.id;
                  save();
                  if (['tai', 'sea', 'ice'].includes(game.modeId)) refreshLiveRigIfSafe();
                  pendingBounceStep = 'baits';
                  featuredPreview = preview;
                  paint();
                }
              }, using ? Z('正在挂钩', 'Active') : Z('挂上此饵', 'Use Bait'))
              : h('button', {
                class: 'btn seal',
                onclick: () => spendCoins(b.price, () => {
                  profile.baits[b.id] = true;
                  profile.liveBait = null;
                  profile.bait = b.id;
                  if (['tai', 'sea', 'ice'].includes(game.modeId)) refreshLiveRigIfSafe();
                  pendingBounceStep = 'baits';
                  featuredPreview = preview;
                  paint();
                })
              }, Z('购买并挂钩', 'Buy & Use'))
          });
        })));
      } else {
        box.append(
          h('div', { class: 'arm-card-grid' },
            h('div', { class: 'arm-supply-bar' },
              h('div', { class: 'arm-supply-copy' },
                h('b', {}, Z('免挂真饵模式', 'No Natural Bait Needed')),
                h('span', {}, targetMode === 'fly'
                  ? Z('飞蝇钓专注毛钩层位与漂流姿态，此栏专供活饵桶与窝料补给。', 'Fly fishing focuses on drift and fly choice; manage live bucket & supplies below.')
                  : Z('路亚直感操控免挂真饵，此栏专供增氧活饵桶与窝料补给。', 'Lure fishing stays artificial-first; manage live bucket & supplies below.'))))));
      }

      if (tab === 'mine') {
        const rows = baitBucket.list();
        const activeLive = profile.liveBait;

        if (rows.length || activeLive) {
          box.append(h('div', { class: 'arm-supply-acts', style: { marginTop: '0' } },
            rows.length > 0 && h('button', {
              class: 'btn sm jade',
              onclick: () => {
                sfx.click();
                baitBucket.stir();
                ui.toast(Z('已免费换水增氧，桶内活饵活力恢复 100%！', 'Fresh water added: bait vigor 100%!'));
                paint();
              }
            }, Z('💧 换水增氧', '💧 Refresh')),
            activeLive && h('button', {
              class: 'btn sm',
              onclick: () => {
                sfx.click();
                profile.liveBait = null;
                save();
                refreshLiveRigIfSafe();
                pendingBounceStep = 'baits';
                paint();
              }
            }, Z('摘下活饵', 'Unhook'))));
        }

        if (!rows.length) {
          const emptyBucketPreview = buildBaitPreview(
            targetMode === 'sea' ? 'sardine' : 'loach',
            Z('🪣 增氧活饵舱待命', '🪣 Aerated Live-Bait Well'),
            {
              live: true,
              bucket: true,
              note: Z('打氧微泡保鲜', 'Oxygenated live tank'),
              detail: Z('前往小铺选购活晶虾、泥鳅或沙丁竹荚鱼即可挂钩诱巨物', 'Stock live shrimp, loach, or sardines from the shop')
            }
          );
          box.append(h('div', { class: 'arm-card-grid' },
            renderGearCard({
              preview: emptyBucketPreview,
              title: Z('🪣 活饵桶空着', '🪣 Bucket Empty'),
              summary: Z('去小铺买一袋活晶虾、泥鳅或沙丁竹荚鱼，回来一键挂钩博巨物。', 'Grab live shrimp, loach, or sardines from the shop and hook in one tap.'),
              metrics: [
                { label: Z('增氧', 'Aeration'), value: '100%' },
                { label: Z('桶内', 'Count'), value: '×0' }
              ],
              price: h('span', { class: 'price' }, Z('待补给', 'Empty')),
              action: h('button', { class: 'btn seal', onclick: () => { sfx.click(); tab = 'shop'; cat = 'baits'; paint(); } }, Z('🏪 去买活饵', '🏪 Buy Live Bait'))
            })));
        } else {
          box.append(h('div', { class: 'arm-card-grid' }, rows.slice(0, 6).map((r) => {
            const on = activeLive === r.id;
            const bDef = BAITFISH[r.id] || {};
            const wTag = bDef.water === 'sea' ? Z('海钓活饵', 'Saltwater') : bDef.water === 'both' ? Z('淡海通用', 'Fresh & Sea') : Z('淡水活饵', 'Freshwater');
            const targets = (knownEats(r.id).length ? knownEats(r.id) : designedEats(r.id).slice(0, 3).map(([fid]) => fid)).map(spName).join('、');
            const preview = buildBaitPreview(r.id, spName(r.id), {
              live: true,
              bucket: true,
              note: wTag,
              detail: Z(`桶内 ×${r.n}，专诱 ${targets}`, `Bucket ×${r.n}, attracts ${targets}`)
            });
            return renderGearCard({
              preview,
              active: on,
              title: `${spName(r.id)} ×${r.n}`,
              badges: [h('span', { class: 'arm-pill-tag' }, wTag)],
              summary: Z(`专诱大物：${targets}`, `Attracts: ${targets}`),
              metrics: [
                { label: Z('鲜活度', 'Vigor'), value: `${Math.round(r.life * 100)}%` },
                { label: Z('桶内数量', 'Bucket'), value: `×${r.n}` }
              ],
              price: h('span', { class: 'price' }, on ? Z('已挂钩待命', 'Hooked') : Z('桶内鲜活', 'Ready')),
              action: h('button', {
                class: `btn ${on ? 'seal' : 'jade'}`,
                onclick: () => {
                  sfx.click();
                  if (on) {
                    profile.liveBait = null;
                    save();
                  } else {
                    hookLiveBait(r.id);
                  }
                  refreshLiveRigIfSafe();
                  pendingBounceStep = 'baits';
                  featuredPreview = preview;
                  paint();
                }
              }, on ? Z('摘下活饵', 'Unhook') : Z('挂上鱼钩', 'Hook Live'))
            });
          })));
        }

        const chumMinePreview = buildChumPreview();
        box.append(h('div', { class: 'arm-card-grid' },
          renderGearCard({
            preview: chumMinePreview,
            title: Z('秘制五谷打窝料', 'Artisan Groundbait Chum'),
            summary: Z(`当前持有：${profile.chum || 0} 团，岸边右侧可直接打窝聚鱼。`, `Owned: ${profile.chum || 0} balls, ready for waterside chumming.`),
            metrics: [
              { label: Z('配方', 'Blend'), value: Z('五谷南极虾', 'Grain & Krill') },
              { label: Z('库存', 'Owned'), value: `×${profile.chum || 0}` }
            ],
            price: h('span', { class: 'price' }, Z(`持有 ×${profile.chum || 0}`, `Owned ×${profile.chum || 0}`)),
            action: h('button', { class: 'btn jade', onclick: () => { sfx.click(); tab = 'shop'; cat = 'baits'; featuredPreview = chumMinePreview; paint(); } }, Z('补充窝料', 'Buy More'))
          }),
          h('div', { class: 'arm-supply-bar' },
            h('div', { class: 'arm-supply-copy' },
              h('b', {}, Z('深水雷管库存', 'Dynamite Stock')),
              h('span', {}, Z(`当前持有 ×${profile.dynamite || 0} 支，可通过质检桌任务奖励持续补给。`, `Owned ×${profile.dynamite || 0}, earned via review desk milestones.`))))));
      } else {
        const liveShopEntries = Object.entries(BAITFISH).filter(([, b]) => (
          targetMode === 'sea' ? (b.water === 'sea' || b.water === 'both') : b.water !== 'sea'
        ));

        if (liveShopEntries.length) {
          box.append(h('div', { class: 'arm-card-grid' }, liveShopEntries.map(([id, b]) => {
            const wTag = b.water === 'sea' ? Z('海钓专供', 'Sea') : b.water === 'both' ? Z('淡海通用', 'Both') : Z('淡水专供', 'Fresh');
            const targets = designedEats(id).slice(0, 3).map(([fid]) => spName(fid)).join('、');
            const have = baitBucket.count(id);
            const preview = buildBaitPreview(id, spName(id), {
              live: true,
              bucket: true,
              note: wTag,
              detail: Z(`每袋 ${b.pack} 尾 · 专诱 ${targets}`, `${b.pack}/bag · attracts ${targets}`)
            });
            return renderGearCard({
              preview,
              title: spName(id),
              badges: [h('span', { class: 'arm-pill-tag' }, wTag)],
              summary: Z(`每袋 ${b.pack} 尾（桶内现有 ×${have}）· 专诱：${targets}`, `${b.pack}/bag (In bucket: ×${have}) · Brings: ${targets}`),
              metrics: [
                { label: Z('每袋', 'Per Bag'), value: `+${b.pack}` },
                { label: Z('现有', 'In Bucket'), value: `×${have}` }
              ],
              price: h('span', { class: 'price' }, `${fmt(b.price)} ${Z('金币', 'coins')}`),
              action: h('button', {
                class: 'btn seal',
                onclick: () => spendCoins(b.price, () => {
                  baitBucket.add(id, b.pack);
                  hookLiveBait(id);
                  ui.toast(Z(`已买下 ${b.pack} 尾${spName(id)}放入增氧桶并自动挂钩！`, `Bought ${b.pack} ${spName(id)} into bucket!`));
                  pendingBounceStep = 'baits';
                  featuredPreview = preview;
                  paint();
                })
              }, Z(`买一袋 (+${b.pack})`, `Buy +${b.pack}`))
            });
          })));
        }

        if (targetMode === 'sea') {
          box.append(
            h('div', { class: 'sec' }, Z('渔港冰鲜海产摊（点亮扇贝/梭子蟹/鱿鱼图鉴 & 鲜活晶虾钓饵）', 'Harbor Crushed-Ice Seafood Market')),
            h('div', { class: 'arm-card-grid' }, MARKET.map((m) => {
              const preview = buildBaitPreview(m.id, spName(m.id), {
                market: true,
                live: !!m.asBait,
                note: m.asBait ? Z('海鲜兼活饵', 'Seafood & live bait') : Z('碎冰海产鲜货', 'Chilled marine catch'),
                detail: L(m) + (m.asBait ? Z(' · 亦可入增氧舱作鲜活钓饵', ' · usable as live bait') : '')
              });
              return renderGearCard({
                preview,
                title: spName(m.id),
                summary: L(m) + (m.asBait ? Z(' · 亦可作鲜活钓饵', ' · usable as live bait') : ''),
                metrics: [
                  { label: Z('数量', 'Qty'), value: `×${m.n}` },
                  { label: Z('用途', 'Use'), value: m.asBait ? Z('料理 / 饵用', 'Cook / bait') : Z('料理 / 图鉴', 'Cook / log') }
                ],
                price: h('span', { class: 'price' }, `${fmt(m.price)} ${Z('金币', 'coins')}`),
                action: h('button', {
                  class: 'btn seal',
                  onclick: () => spendCoins(m.price, () => {
                    if (m.asBait) baitBucket.add(m.id, m.n);
                    for (let i = 0; i < Math.min(m.n, 3); i++) recordMarket(m.id);
                    ui.toast(Z(`已买下${spName(m.id)}！`, `Bought ${spName(m.id)}!`));
                    featuredPreview = preview;
                    paint();
                  })
                }, Z('购买', 'Buy'))
              });
            })));
        }

        const chumShopPreview = buildChumPreview();
        box.append(h('div', { class: 'arm-card-grid' },
          renderGearCard({
            preview: chumShopPreview,
            title: Z('秘制五谷腥香窝料 ×10', 'Chum Pack ×10'),
            summary: Z(`当前持有：${profile.chum || 0} 团，补一包就能继续打窝提口。`, `Owned: ${profile.chum || 0}, restock for instant chumming.`),
            metrics: [
              { label: Z('每份', 'Pack'), value: '+10' },
              { label: Z('现有', 'Owned'), value: `×${profile.chum || 0}` }
            ],
            price: h('span', { class: 'price' }, `1,500 ${Z('金币', 'coins')}`),
            action: h('button', {
              class: 'btn seal',
              onclick: () => spendCoins(1500, () => {
                profile.chum = (profile.chum || 0) + 10;
                pendingBounceStep = 'baits';
                featuredPreview = buildChumPreview();
                paint();
              })
            }, Z('买 10 团', 'Buy ×10'))
          }),
          h('div', { class: 'arm-supply-bar' },
            h('div', { class: 'arm-supply-copy' },
              h('b', {}, Z('模拟钓资补给', 'Free Coin Supply')),
              h('span', {}, Z('一键补充金币测试不同渔具组合，无需离开工作台。', 'Top up test coins without leaving the workbench.'))),
            h('div', { class: 'arm-supply-acts' },
              ...TOPUPS.map((tp) => h('button', {
                type: 'button',
                class: 'btn jade sm',
                onclick: () => {
                  profile.coins = (profile.coins || 0) + tp.coins;
                  save();
                  sfx.coin && sfx.coin();
                  if (ui.refresh) ui.refresh();
                  paint();
                }
              }, `+${fmt(tp.coins)}`))))));
      }
    }

    function renderLandingGearSection(box) {
      const cur = (profile.settings && profile.settings.landingGear) || 'auto';
      box.append(
        h('div', { class: 'arm-sec' },
          h('h3', {}, Z('🔱 ⑤ 起鱼利器（硅胶深兜抄网 · 316海钓搭钩 · 钛金碳纤三叉起鱼器）', '🔱 ⑤ Landing Weapons (Silicone Net · 316 Gaff · Ti-Gold Carbon Trident)')),
          h('small', {}, Z('三大起鱼重器已为您免费配齐入库！自由指定大鱼翻白后按【空格】使用的起鱼器械', 'All 3 landing rigs unlocked! Choose how big fish are landed on Space'))),
        h('div', { class: 'arm-wide-grid' }, LANDING_MODES.map((item) => {
          const on = cur === item.id;
          const preview = buildLandingPreview(item);
          return renderGearCard({
            preview,
            active: on,
            title: `${item.icon} ${Z(item.zh, item.en)}`,
            badges: [on ? h('span', { class: 'arm-pill-tag' }, Z('当前启用', 'Active')) : null],
            summary: Z(item.descZh, item.descEn),
            metrics: [
              { label: Z('策略', 'Strategy'), value: Z(item.shortZh, item.shortEn) },
              { label: Z('适用', 'Range'), value: item.id === 'net' ? '<40kg' : item.id === 'gaff' ? '4.5-25kg' : '5kg+' }
            ],
            price: h('span', { class: 'price' }, Z('已配齐入库', 'Unlocked')),
            action: h('button', {
              class: `btn ${on ? '' : 'jade'}`,
              disabled: on,
              onclick: () => {
                sfx.click();
                profile.settings.landingGear = item.id;
                save();
                ui.toast(Z(`已切换起鱼策略为：${item.zh}`, `Landing gear set to: ${item.en}`));
                pendingBounceStep = 'landing';
                featuredPreview = preview;
                paint();
              }
            }, on ? Z('正在使用', 'Selected') : Z('启用此方案', 'Select'))
          });
        })));
    }

    let paintAllToken = 0;
    function paint({ preserveScroll = true } = {}) {
      const myPaintToken = ++paintAllToken;
      const savedScrollTop = scrollBox ? scrollBox.scrollTop : 0;
      const savedSplitScrollTop = splitWrap ? splitWrap.scrollTop : 0;
      cat = normalizeWorkbenchCategory(targetMode, cat);

      const nextListSig = `${tab}|${cat}|${targetMode}`;
      shouldAnimateCards = nextListSig !== lastListSig;
      lastListSig = nextListSig;

      if (previewContextSig !== nextListSig) {
        previewContextSig = nextListSig;
        if (!featuredPreview) featuredPreview = fallbackPreviewForState();
      }

      const spotLabel = game.spotDef ? L(game.spotDef) : Z('营地整备', 'Camp');
      const modeLabel = MODES[game.modeId] ? L(MODES[game.modeId]) : '';
      const coinTxt = isDev && profile.coins >= 99999999 ? '∞' : fmt(profile.coins);

      headHost.innerHTML = '';
      headHost.append(...renderHeaderBar(spotLabel, modeLabel, coinTxt));

      topBarHost.innerHTML = '';
      topBarHost.append(renderTopCapsules());

      rigBarHost.innerHTML = '';
      rigBarHost.append(renderRigFlowStrip());

      catsHost.innerHTML = '';
      catsHost.append(renderCategoryPills());

      heroActionsByKey.clear();
      cardAnimCursor = 0;
      sectionsHost.innerHTML = '';
      const step3Cat = rigStepCategoryForMode(targetMode);
      if (cat === 'all') {
        renderRodsSection(sectionsHost);
        window.requestAnimationFrame(() => {
          if (myPaintToken !== paintAllToken || !sectionsHost.isConnected) return;
          renderLinesAndReelsSection(sectionsHost);
          if (searchQuery) applySearchFilter();
          window.requestAnimationFrame(() => {
            if (myPaintToken !== paintAllToken || !sectionsHost.isConnected) return;
            if (searchQuery || step3Cat === 'hooks') renderHooksAndFloatSection(sectionsHost);
            if (searchQuery || step3Cat === 'lures') renderLuresAndFliesSection(sectionsHost);
            if (searchQuery) applySearchFilter();
            window.requestAnimationFrame(() => {
              if (myPaintToken !== paintAllToken || !sectionsHost.isConnected) return;
              renderBaitsAndBucketSection(sectionsHost);
              renderLandingGearSection(sectionsHost);
              if (searchQuery) applySearchFilter();
              if (preserveScroll) {
                if (scrollBox) scrollBox.scrollTop = savedScrollTop;
                if (splitWrap && savedSplitScrollTop) splitWrap.scrollTop = savedSplitScrollTop;
              }
            });
          });
        });
      } else if (cat === 'rods') {
        renderRodsSection(sectionsHost);
      } else if (cat === 'lines') {
        renderLinesAndReelsSection(sectionsHost);
      } else if (cat === 'hooks') {
        renderHooksAndFloatSection(sectionsHost);
      } else if (cat === 'lures') {
        renderLuresAndFliesSection(sectionsHost);
      } else if (cat === 'baits') {
        renderBaitsAndBucketSection(sectionsHost);
      } else {
        renderLandingGearSection(sectionsHost);
      }

      const wantWelcome = isFirstOpenFlourish;
      isFirstOpenFlourish = false;
      applyFeaturedPreview(featuredPreview || fallbackPreviewForState(), {
        welcomeFlourish: wantWelcome,
        animateInfo: !wantWelcome
      });

      if (searchQuery) applySearchFilter();
      if (preserveScroll) {
        if (scrollBox) scrollBox.scrollTop = savedScrollTop;
        if (splitWrap && savedSplitScrollTop) splitWrap.scrollTop = savedSplitScrollTop;
      }

      // Post-render tactile spring micro-interactions
      if (pendingBounceStep) {
        const key = pendingBounceStep;
        pendingBounceStep = null;
        const el = root.querySelector(`[data-rig-step="${key}"]`);
        if (el) springPop(el, 0.92, 1.06);
      }
      if (pendingBouncePreset) {
        const pid = pendingBouncePreset;
        pendingBouncePreset = null;
        const pel = root.querySelector(`[data-float-preset="${pid}"]`);
        if (pel) springPop(pel, 0.93, 1.05);
      }
    }

    paint({ preserveScroll: false });
  }, {
    wide: true,
    onClose: () => {
      if (cleanupArmoryTour) cleanupArmoryTour();
      stopKoiLoader();
      lastHeroUrl = '';
      if (previewStage) {
        previewStage.destroy();
        previewStage = null;
      }
      if (snapshotSig() !== initialSig && !dirtyLive && game.mode && ['ready', 'retrieve', 'waiting', 'settling', 'jig', 'drift'].includes(game.mode.state)) {
        if (METHOD_KEYS.includes(game.modeId)) game.setMode(game.modeId);
      }
      if (ui.refresh) ui.refresh();
    }
  });
}
