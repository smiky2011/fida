/* Dynamic Leaderboard & Pond Ecology Visualizations for Fida Fishing
   Follows slim-web-design: crisp opaque pastel gradients, tabular numbers,
   Q-elastic clip-path capsule racing bars, 420ms rolling counters,
   PB vs Server Skyline twin-column comparison, and Pond Eco micro-gauges. */

import { clamp } from './core_slimshi.js';
import { SPECIES } from './content_slimshi.js';
import { profile } from './profile_slimshi.js';
import { sfx } from './audio_slimshi.js';

const LB_STYLE_ID = 'fida-lb-viz-style';

/* Featured quick-filter species capsules for the "Biggest Fish" board */
const LB_HOT_SPECIES = [
  { id: '', icon: '🏆', zh: '全部鱼王', en: 'All Giants' },
  { id: 'giant', icon: '🐋', zh: '百斤巨物', en: '50kg Monster' },
  { id: 'blackcarp', icon: '🐟', zh: '巨青', en: 'Black Carp' },
  { id: 'bluefin', icon: '🍣', zh: '蓝鳍金枪', en: 'Bluefin Tuna' },
  { id: 'marlin', icon: '🗡️', zh: '旗鱼', en: 'Blue Marlin' },
  { id: 'mandarin', icon: '🐡', zh: '鳜鱼', en: 'Mandarin' },
  { id: 'bass', icon: '🎣', zh: '大口黑鲈', en: 'Largemouth Bass' },
  { id: 'char', icon: '❄️', zh: '红点鲑', en: 'Arctic Char' },
  { id: 'salmon', icon: '🧡', zh: '大西洋鲑', en: 'Atlantic Salmon' }
];

/* 9 Representative species for PB vs Server Record Skyline Strip */
const LB_SKYLINE_SPECIES = [
  { id: 'giant', icon: '🐋', shortZh: '百斤巨物', shortEn: 'Monster' },
  { id: 'marlin', icon: '🗡️', shortZh: '旗鱼', shortEn: 'Marlin' },
  { id: 'bluefin', icon: '🍣', shortZh: '蓝鳍金枪', shortEn: 'Bluefin' },
  { id: 'blackcarp', icon: '🐟', shortZh: '巨青', shortEn: 'BlackCarp' },
  { id: 'grouper', icon: '🪸', shortZh: '石斑', shortEn: 'Grouper' },
  { id: 'salmon', icon: '🧡', shortZh: '大西洋鲑', shortEn: 'Salmon' },
  { id: 'pike', icon: '⚡', shortZh: '狗鱼', shortEn: 'Pike' },
  { id: 'bass', icon: '🎣', shortZh: '大口黑鲈', shortEn: 'Bass' },
  { id: 'mandarin', icon: '🐡', shortZh: '鳜鱼', shortEn: 'Mandarin' },
  { id: 'char', icon: '❄️', shortZh: '红点鲑', shortEn: 'Char' }
];

const _skylineCache = {
  key: '',
  at: 0,
  items: null
};

export function invalidateLeaderboardVizCache() {
  _skylineCache.key = '';
  _skylineCache.at = 0;
  _skylineCache.items = null;
}

function lbInjectStyles() {
  if (typeof document === 'undefined' || document.getElementById(LB_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = LB_STYLE_ID;
  st.textContent = `
    .lb-viz-wrap {
      display: flex;
      flex-direction: column;
      gap: 12px;
      font-family: var(--sl-ui-font, var(--serif, "Fida Formal Serif", "Noto Serif SC", "Songti SC", "STSong", serif));
      color: var(--sl-ink, #1d3a50);
    }
    .lb-num {
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
    }

    /* Top Control Toolbar */
    .lb-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 10px;
      padding: 10px 12px;
      border-radius: 14px;
      background: linear-gradient(180deg, #ffffff 0%, #f5f9fe 100%);
      border: 1px solid var(--sl-line, #d4e2ef);
      box-shadow: 0 4px 14px -8px rgba(29, 58, 80, 0.12);
    }
    .lb-toolbar-left, .lb-toolbar-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .lb-sky-toggle {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid #bfe0d4;
      background: linear-gradient(180deg, #f2fbf7 0%, #e1f5ec 100%);
      color: #1f6f58;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 0.22s cubic-bezier(.34, 1.56, .64, 1), box-shadow 0.2s ease, background 0.2s ease;
    }
    .lb-sky-toggle:hover {
      transform: translateY(-1px) scale(1.02);
      box-shadow: 0 4px 12px -4px rgba(36, 128, 106, 0.26);
    }
    .lb-sky-toggle.is-on {
      background: linear-gradient(135deg, #d5f3e7 0%, #d9ecfb 100%);
      border-color: #82c8b5;
      color: #165946;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.85), 0 3px 10px -4px rgba(36, 128, 106, 0.25);
    }

    /* Cute Species Quick-Filter Capsules */
    .lb-sp-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      border-radius: 13px;
      background: #f6fafe;
      border: 1px solid #ddeaf6;
    }
    .lb-sp-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid #d7e6f4;
      background: #ffffff;
      color: #355b7c;
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.35;
      cursor: pointer;
      user-select: none;
      transition: transform 0.24s cubic-bezier(.34, 1.56, .64, 1), background 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
    }
    .lb-sp-pill:hover {
      transform: translateY(-1px) scale(1.03);
      background: #eef6fd;
      border-color: #accdec;
    }
    .lb-sp-pill.is-active {
      background: linear-gradient(135deg, #e1f3fe 0%, #dff5ec 100%);
      border-color: #6db3e8;
      color: #16466d;
      font-weight: 700;
      transform: scale(1.04);
      box-shadow: 0 3px 10px -3px rgba(58, 127, 193, 0.28);
    }
    .lb-sp-pill .lb-sp-ico {
      font-size: 13.5px;
      line-height: 1;
    }
    .lb-sp-select {
      margin-left: auto;
      padding: 4px 9px;
      border-radius: 999px;
      border: 1px solid #cde0f0;
      background: #ffffff;
      color: #2c5273;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      outline: none;
    }
    .lb-sp-select:focus {
      border-color: #5ca4e0;
      box-shadow: 0 0 0 2px rgba(92, 164, 224, 0.2);
    }

    /* Racing Capsule Bar Chart Stage */
    .lb-stage {
      display: flex;
      flex-direction: column;
      gap: 7px;
      min-height: 120px;
    }
    @keyframes lbRowSpring {
      from {
        opacity: 0;
        transform: translateY(6px) scale(0.988);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    .lb-race-row {
      position: relative;
      display: grid;
      grid-template-columns: 42px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      padding: 8px 11px;
      border-radius: 13px;
      background: #ffffff;
      border: 1px solid #e1ecf6;
      box-shadow: 0 2px 6px -4px rgba(29, 58, 80, 0.08);
      cursor: pointer;
      animation: lbRowSpring 0.44s cubic-bezier(.22, 1, .36, 1) both;
      animation-delay: calc(min(var(--i, 0), 12) * 32ms);
      transition: transform 0.2s cubic-bezier(.34, 1.56, .64, 1), border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .lb-race-row:hover {
      transform: translateY(-1.5px);
      border-color: #9fc6e8;
      box-shadow: 0 8px 18px -10px rgba(29, 58, 80, 0.2);
    }

    /* Honor Tiers - Opaque Clear Pastels */
    .lb-race-row.is-top1 {
      background: linear-gradient(90deg, #fffdf6 0%, #fff8e6 100%);
      border-color: #efd084;
    }
    .lb-race-row.is-top2 {
      background: linear-gradient(90deg, #fafdff 0%, #f0f6fd 100%);
      border-color: #c5daef;
    }
    .lb-race-row.is-top3 {
      background: linear-gradient(90deg, #fffaf6 0%, #fef1e6 100%);
      border-color: #eec4a2;
    }
    .lb-race-row.is-me {
      background: linear-gradient(90deg, #f3f0ff 0%, #fff3f1 100%);
      border-color: #b7acf0;
      box-shadow: inset 3.5px 0 0 #6b58d6, 0 6px 16px -8px rgba(107, 88, 214, 0.26);
    }

    /* Rank Badge */
    .lb-rank-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 28px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      background: #edf5fc;
      color: #486e8f;
      border: 1px solid #d8e7f4;
    }
    .lb-race-row.is-top1 .lb-rank-badge {
      background: #fff3c8;
      border-color: #ecc365;
      color: #8b5a06;
      font-size: 15px;
    }
    .lb-race-row.is-top2 .lb-rank-badge {
      background: #e9f2fb;
      border-color: #bcd3ea;
      color: #2f5e88;
      font-size: 15px;
    }
    .lb-race-row.is-top3 .lb-rank-badge {
      background: #fdebd9;
      border-color: #eab892;
      color: #8c4619;
      font-size: 15px;
    }
    .lb-race-row.is-me .lb-rank-badge {
      border-color: #a99ce9;
      color: #513eb8;
    }

    /* Center Capsule Track + Clip-Path Fill */
    .lb-bar-col {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .lb-row-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .lb-angler-name {
      font-size: 14px;
      font-weight: 650;
      color: #1c3950;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 180px;
    }
    .lb-me-chip {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: #e8e3fc;
      color: #533fb8;
      border: 1px solid #c6bdf3;
    }
    .lb-gap-chip {
      display: inline-flex;
      align-items: center;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: #fdece9;
      color: #ad3a2b;
      border: 1px solid #f4c4bc;
    }
    .lb-gap-chip.is-crown {
      background: #fff3cf;
      color: #8a5a08;
      border-color: #ecd07b;
    }
    .lb-fish-sub {
      font-size: 11.5px;
      font-weight: 500;
      color: #597e9e;
      white-space: nowrap;
    }
    .lb-status-chip {
      display: inline-flex;
      align-items: center;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid #cfe0ee;
      background: #f5f9fd;
      color: #617f99;
    }
    .lb-status-chip.on {
      background: #eafaf1;
      border-color: #9ed5b4;
      color: #1b7a56;
    }

    /* Capsule Bar Slot (slim-web-design clip-path pattern) */
    .lb-bar-track {
      position: relative;
      height: 12px;
      border-radius: 999px;
      background: #eaf2fa;
      overflow: hidden;
      box-shadow: inset 0 1px 2px rgba(29, 58, 80, 0.06);
    }
    .lb-race-row.is-top1 .lb-bar-track { background: #faefd4; }
    .lb-race-row.is-top2 .lb-bar-track { background: #e8f0f9; }
    .lb-race-row.is-top3 .lb-bar-track { background: #fae8da; }
    .lb-race-row.is-me .lb-bar-track { background: #e8e4f8; }

    .lb-bar-fill {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: 999px;
      /* Default Top 4~10 Mint-Lagoon Clear Gradient */
      background: linear-gradient(90deg, #d7f4ea 0%, #9fe2cd 54%, #6fcfb6 100%);
      clip-path: inset(0 calc(100% - var(--p-cur, 0) * 1%) 0 0 round 999px);
      transition: clip-path 0.64s cubic-bezier(.22, 1, .36, 1) calc(min(var(--i, 0), 12) * 32ms);
      will-change: clip-path;
    }
    .lb-race-row.is-top1 .lb-bar-fill {
      /* Warm Gold Dawn */
      background: linear-gradient(90deg, #ffefb5 0%, #fcd271 52%, #f4b742 100%);
    }
    .lb-race-row.is-top2 .lb-bar-fill {
      /* Clear Sky Frost Silver */
      background: linear-gradient(90deg, #e2effc 0%, #bad7f3 52%, #92bee8 100%);
    }
    .lb-race-row.is-top3 .lb-bar-fill {
      /* Peach Warm Copper */
      background: linear-gradient(90deg, #fde4cf 0%, #f6be94 52%, #eb9e68 100%);
    }
    .lb-race-row.is-me:not(.is-top1):not(.is-top2):not(.is-top3) .lb-bar-fill {
      background: linear-gradient(90deg, #dfd9fb 0%, #b4a7f5 52%, #9181ea 100%);
    }

    /* Right Value + Visit Action */
    .lb-val-col {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: center;
      gap: 3px;
      white-space: nowrap;
    }
    .lb-val-main {
      font-size: 15px;
      font-weight: 750;
      color: #18354c;
      line-height: 1.15;
    }
    .lb-val-unit {
      font-size: 11.5px;
      font-weight: 600;
      color: #5b80a0;
      margin-left: 2px;
    }
    .lb-visit-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid #bde0d3;
      background: #ecf9f3;
      color: #1f7058;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      opacity: 0.86;
      transition: opacity 0.16s ease, transform 0.2s cubic-bezier(.34, 1.56, .64, 1), background 0.16s ease;
    }
    .lb-race-row:hover .lb-visit-btn,
    .lb-visit-btn:focus-visible {
      opacity: 1;
      background: #d6f3e6;
      border-color: #87cbb4;
      transform: scale(1.04);
    }

    /* My Standings Sticky Footer Card (when on another page) */
    .lb-mine-box {
      padding: 9px 11px;
      border-radius: 14px;
      background: linear-gradient(90deg, #f5f2ff 0%, #fff6f4 100%);
      border: 1px dashed #b7acf0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .lb-mine-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-weight: 700;
      color: #5240b5;
    }

    /* Skyline Comparison Strip (PB vs Server Record) */
    .lb-skyline-card {
      border-radius: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #f4f9fe 100%);
      border: 1px solid #d3e3f2;
      box-shadow: 0 6px 20px -12px rgba(29, 58, 80, 0.14);
      overflow: hidden;
    }
    .lb-skyline-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      background: linear-gradient(90deg, #eef8f4 0%, #edf5fd 100%);
      border-bottom: 1px solid #dceaf5;
      cursor: pointer;
      user-select: none;
    }
    .lb-skyline-title {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 700;
      color: #1b3b53;
    }
    .lb-skyline-legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      font-size: 11.5px;
      font-weight: 600;
      color: #466b8a;
    }
    .lb-leg-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .lb-leg-swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      display: inline-block;
    }
    .lb-leg-swatch.pb {
      background: linear-gradient(180deg, #62caa9 0%, #a8e4cf 100%);
      border: 1px solid #4fb393;
    }
    .lb-leg-swatch.srv {
      background: linear-gradient(180deg, #63ace8 0%, #add4f7 100%);
      border: 1px solid #4c94d0;
    }
    .lb-dom-pill {
      padding: 2px 8px;
      border-radius: 999px;
      background: #ffffff;
      border: 1px solid #c9dfef;
      color: #24577d;
      font-size: 11px;
      font-weight: 700;
    }
    .lb-skyline-body {
      padding: 12px 12px 10px;
    }
    .lb-skyline-grid {
      display: grid;
      grid-template-columns: repeat(10, minmax(56px, 1fr));
      gap: 6px;
      align-items: end;
      overflow-x: auto;
      padding-bottom: 4px;
    }
    .lb-sky-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 6px 4px;
      border-radius: 11px;
      background: #f8fbff;
      border: 1px solid #e5eff8;
      cursor: pointer;
      transition: transform 0.2s cubic-bezier(.34, 1.56, .64, 1), background 0.18s ease, border-color 0.18s ease;
    }
    .lb-sky-col:hover {
      transform: translateY(-2px);
      background: #eef6fe;
      border-color: #a9cde9;
    }
    .lb-sky-col.is-crown {
      background: linear-gradient(180deg, #fffdf4 0%, #f2fbf7 100%);
      border-color: #bfe2cf;
    }
    .lb-sky-pct {
      font-size: 10.5px;
      font-weight: 700;
      color: #5a7f9e;
      line-height: 1.2;
      white-space: nowrap;
    }
    .lb-sky-col.is-crown .lb-sky-pct {
      color: #1d7a59;
    }
    .lb-sky-towers {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      gap: 4px;
      height: 82px;
      width: 100%;
      padding: 0 4px;
      border-bottom: 1.5px solid #d7e6f4;
    }
    .lb-tower-slot {
      position: relative;
      width: 13px;
      height: 100%;
      border-radius: 6px 6px 2px 2px;
      background: #ebf3fa;
      overflow: hidden;
    }
    .lb-tower-fill {
      position: absolute;
      inset: 0;
      border-radius: 6px 6px 2px 2px;
      clip-path: inset(calc(100% - var(--h-cur, 0) * 1%) 0 0 0 round 6px 6px 2px 2px);
      transition: clip-path 0.68s cubic-bezier(.22, 1, .36, 1) calc(var(--i, 0) * 36ms);
      will-change: clip-path;
    }
    .lb-tower-fill.is-pb {
      background: linear-gradient(180deg, #5ec9a7 0%, #a9e6d1 100%);
    }
    .lb-tower-fill.is-srv {
      background: linear-gradient(180deg, #5ea9e6 0%, #b2d8f8 100%);
    }
    .lb-sky-sp {
      font-size: 11.5px;
      font-weight: 650;
      color: #20405a;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .lb-sky-nums {
      display: flex;
      flex-direction: column;
      align-items: center;
      font-size: 10px;
      line-height: 1.25;
      color: #5b809f;
      white-space: nowrap;
    }
    .lb-sky-nums b {
      color: #1f7458;
      font-weight: 700;
    }

    /* Real Angler Directory Eco Micro-Dashboard */
    .lb-eco-dash {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 11px 14px;
      margin: 6px 0 12px;
      border-radius: 15px;
      background: linear-gradient(135deg, #f3fbf8 0%, #f1f7fe 55%, #fdf7f2 100%);
      border: 1px solid #cfe3f0;
      box-shadow: 0 5px 18px -10px rgba(29, 58, 80, 0.14);
    }
    .lb-eco-kpis {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    .lb-eco-kpi {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 11px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #dceaf5;
      box-shadow: 0 2px 6px -4px rgba(29, 58, 80, 0.08);
    }
    @keyframes lbPulseGreen {
      0%, 100% {
        transform: scale(1);
        box-shadow: 0 0 0 0 rgba(43, 196, 125, 0.55);
      }
      50% {
        transform: scale(1.12);
        box-shadow: 0 0 0 6px rgba(43, 196, 125, 0);
      }
    }
    .lb-pulse-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #2bc47d;
      display: inline-block;
      flex-shrink: 0;
      animation: lbPulseGreen 2s ease-in-out infinite;
    }
    .lb-pulse-dot.is-off {
      background: #9db0c0;
      animation: none;
    }
    .lb-eco-val {
      font-size: 15px;
      font-weight: 800;
      color: #19384f;
      line-height: 1.1;
    }
    .lb-eco-lbl {
      font-size: 11.5px;
      font-weight: 600;
      color: #567b9b;
    }

    /* Per-Angler Card Mini Fish Richness Progress Bar */
    .lb-pond-meter-wrap {
      margin-top: 6px;
      padding: 6px 8px;
      border-radius: 10px;
      background: #f5f9fd;
      border: 1px solid #e2edf7;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .lb-pond-meter-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 11px;
      font-weight: 600;
      color: #466b8a;
    }
    .lb-pond-meter-track {
      height: 7px;
      border-radius: 999px;
      background: #e5eff9;
      overflow: hidden;
    }
    .lb-pond-meter-fill {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #b8ecd9 0%, #6fd0b3 58%, #58b4e3 100%);
      clip-path: inset(0 calc(100% - var(--p-cur, 0) * 1%) 0 0 round 999px);
      transition: clip-path 0.6s cubic-bezier(.22, 1, .36, 1) calc(min(var(--i, 0), 12) * 28ms);
    }
    .lb-pond-meter-fill.is-rich {
      background: linear-gradient(90deg, #a7e8d0 0%, #68caa9 48%, #f4c469 100%);
    }

    @media (max-width: 680px) {
      .lb-race-row {
        grid-template-columns: 34px minmax(0, 1fr) auto;
        gap: 7px;
        padding: 7px 8px;
      }
      .lb-angler-name { max-width: 120px; font-size: 13px; }
      .lb-skyline-grid {
        grid-template-columns: repeat(5, minmax(58px, 1fr));
      }
    }
  `;
  document.head.appendChild(st);
}

function lbEl(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  const appendKid = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(appendKid);
    else if (c instanceof Node) node.appendChild(c);
    else node.appendChild(document.createTextNode(String(c)));
  };
  kids.forEach(appendKid);
  return node;
}

function lbFmtKg(kg) {
  const n = Number(kg) || 0;
  return n >= 10 ? n.toFixed(1) : n.toFixed(2);
}

function lbAnimateNumber(el, targetValue, decimals = 0, durationMs = 420, delayMs = 0) {
  const end = Number(targetValue) || 0;
  const formatVal = (v) => {
    if (decimals === 'kg') return lbFmtKg(v);
    if (decimals > 0) return v.toFixed(decimals);
    return String(Math.round(v));
  };
  if (typeof requestAnimationFrame === 'undefined' || end <= 0) {
    el.textContent = formatVal(end);
    return;
  }
  el.textContent = formatVal(0);
  const startAt = performance.now() + delayMs;
  const step = (now) => {
    if (!el.isConnected && now > startAt + 80) return;
    if (now < startAt) {
      requestAnimationFrame(step);
      return;
    }
    const t = clamp((now - startAt) / durationMs, 0, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = formatVal(end * eased);
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = formatVal(end);
  };
  requestAnimationFrame(step);
}

function lbGetMyLocalSpeciesPb(spId) {
  let best = (profile.dex && profile.dex[spId] && Number(profile.dex[spId].best)) || 0;
  if (Array.isArray(profile.aquarium)) {
    for (const f of profile.aquarium) {
      if (f && f.kind === 'fish' && f.id === spId && f.weightKg > best) {
        best = f.weightKg;
      }
    }
  }
  return best;
}

function lbTheoreticalMaxKg(spId) {
  const sp = SPECIES[spId];
  if (!sp || !sp.len || !sp.a || !sp.b) return 10;
  return (sp.a * Math.pow(sp.len[1], sp.b)) / 1000;
}

function lbAllFishSpeciesIds() {
  return Object.keys(SPECIES).filter((id) => {
    const sp = SPECIES[id];
    return sp && sp.len && !sp.kind;
  });
}

/**
 * Renders the full Dynamic Racing Capsule Bar Chart + Species Quick-Filter Pills
 * + PB vs Server Record Skyline Comparison Strip inside `body`.
 */
export async function renderLeaderboardViz({
  body,
  state,
  boards,
  api,
  ping,
  refreshMe,
  isOnline,
  currentUser,
  errText,
  openPond,
  showBoardModeToggle = false,
  zh
}) {
  lbInjectStyles();
  const tr = (a, b) => (zh() ? a : b);
  const spName = (id) => (SPECIES[id] ? (zh() ? SPECIES[id].zh : SPECIES[id].en) : id || '');

  if (state.showSkyline === undefined) state.showSkyline = true;
  if (!state.boardMode) state.boardMode = 'public';

  body.innerHTML = '';
  const wrap = lbEl('div', { class: 'lb-viz-wrap' });
  body.appendChild(wrap);

  /* ---- 1. Top Segmented Controls + Skyline Toggle + Live Refresh ---- */
  const toolbar = lbEl('div', { class: 'lb-toolbar' });
  const leftTools = lbEl('div', { class: 'lb-toolbar-left' });
  const rightTools = lbEl('div', { class: 'lb-toolbar-right' });

  const makeSeg = (opts, curVal, onPick) => lbEl(
    'div',
    { class: 'seg' },
    opts.map(([val, zhLbl, enLbl]) => lbEl(
      'button',
      {
        class: val === curVal ? 'on' : '',
        onclick: () => {
          if (val === curVal) return;
          sfx.click();
          onPick(val);
        }
      },
      tr(zhLbl, enLbl)
    ))
  );

  const stageWrap = lbEl('div', { class: 'lb-stage' });
  const pillsHost = lbEl('div', {});
  const skylineHost = lbEl('div', {});

  let renderToken = 0;

  const rebuildPills = () => {
    pillsHost.innerHTML = '';
    if (state.board !== 'biggest') return;
    const bar = lbEl('div', { class: 'lb-sp-bar', role: 'tablist', 'aria-label': tr('热门鱼种快筛', 'Popular species quick filter') });
    for (const item of LB_HOT_SPECIES) {
      if (item.id && !SPECIES[item.id]) continue;
      const active = (state.species || '') === item.id;
      bar.appendChild(lbEl(
        'button',
        {
          class: `lb-sp-pill ${active ? 'is-active' : ''}`.trim(),
          type: 'button',
          onclick: () => {
            if ((state.species || '') === item.id) return;
            sfx.click();
            state.species = item.id;
            state.page = 0;
            rebuildPills();
            loadAndPaintRace();
          }
        },
        lbEl('span', { class: 'lb-sp-ico' }, item.icon),
        lbEl('span', {}, tr(item.zh, item.en))
      ));
    }
    const fishIds = lbAllFishSpeciesIds();
    const moreSelect = lbEl(
      'select',
      {
        class: 'lb-sp-select',
        'aria-label': tr('更多鱼种筛选', 'More species'),
        onchange: () => {
          sfx.click();
          state.species = moreSelect.value;
          state.page = 0;
          rebuildPills();
          loadAndPaintRace();
        }
      },
      lbEl('option', { value: '' }, tr('📋 全部鱼种名录…', '📋 Every species…')),
      fishIds.map((id) => lbEl('option', { value: id, selected: state.species === id }, spName(id)))
    );
    moreSelect.value = state.species || '';
    bar.appendChild(moreSelect);
    pillsHost.appendChild(bar);
  };

  const leftSegs = [
    makeSeg(boards, state.board, (v) => {
      state.board = v;
      if (v !== 'biggest') state.species = '';
      state.page = 0;
      renderLeaderboardViz({
        body, state, boards, api, ping, refreshMe, isOnline, currentUser, errText, openPond, showBoardModeToggle, zh
      });
    }),
    makeSeg([['all', '总榜', 'All time'], ['week', '本周', 'This week']], state.scope, (v) => {
      state.scope = v;
      state.page = 0;
      renderLeaderboardViz({
        body, state, boards, api, ping, refreshMe, isOnline, currentUser, errText, openPond, showBoardModeToggle, zh
      });
    })
  ];
  if (showBoardModeToggle) {
    leftSegs.push(makeSeg(
      [['public', '🌍 全服正式榜', '🌍 Public Board'], ['dev', '🛠️ 开发者沙盒榜', '🛠️ Dev Sandbox']],
      state.boardMode || 'public',
      (v) => {
        state.boardMode = v;
        state.page = 0;
        invalidateLeaderboardVizCache();
        renderLeaderboardViz({
          body, state, boards, api, ping, refreshMe, isOnline, currentUser, errText, openPond, showBoardModeToggle, zh
        });
      }
    ));
  }
  leftTools.append(...leftSegs);

  const skyBtn = lbEl(
    'button',
    {
      type: 'button',
      class: `lb-sky-toggle ${state.showSkyline ? 'is-on' : ''}`.trim(),
      onclick: () => {
        sfx.click();
        state.showSkyline = !state.showSkyline;
        skyBtn.className = `lb-sky-toggle ${state.showSkyline ? 'is-on' : ''}`.trim();
        renderSkylineSection();
        if (state.showSkyline) {
          skylineHost.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    },
    '📊 ',
    tr('鱼种纪录对比图', 'PB vs Server Skyline')
  );

  const refreshBtn = lbEl(
    'button',
    {
      class: 'btn sm',
      type: 'button',
      title: tr('实时刷新榜单与全服鱼种纪录', 'Refresh live leaderboard & records'),
      onclick: async (e) => {
        sfx.click();
        const btn = e.currentTarget;
        btn.disabled = true;
        invalidateLeaderboardVizCache();
        await ping();
        if (isOnline() && currentUser()) await refreshMe();
        renderLeaderboardViz({
          body, state, boards, api, ping, refreshMe, isOnline, currentUser, errText, openPond, showBoardModeToggle, zh
        });
      }
    },
    tr('🔄 刷新榜单', '🔄 Refresh')
  );

  rightTools.append(skyBtn, refreshBtn);
  toolbar.append(leftTools, rightTools);
  wrap.append(toolbar, pillsHost, stageWrap, skylineHost);

  rebuildPills();

  /* ---- Helper to build one animated capsule racing row ---- */
  const buildRaceRow = (row, idx, maxVal, prevRowForMe, secondRowForTop1) => {
    const userObj = currentUser();
    const isMe = Boolean(userObj && row.user === userObj.id);
    const tierCls = row.rank === 1 ? 'is-top1' : row.rank === 2 ? 'is-top2' : row.rank === 3 ? 'is-top3' : '';
    const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
    const pctVal = maxVal > 0 ? clamp((Number(row.value) / maxVal) * 100, row.value > 0 ? 7 : 0, 100) : 0;

    let gapBadge = null;
    if (isMe) {
      if (row.rank === 1) {
        const lead = secondRowForTop1 ? Math.max(0, Number(row.value) - Number(secondRowForTop1.value)) : 0;
        const leadTxt = lead > 0
          ? (state.board === 'biggest'
            ? tr(`👑 独占鳌头 · 领先第2名 ${lead.toFixed(2)} kg`, `👑 #1 · Leads #2 by ${lead.toFixed(2)} kg`)
            : tr(`👑 独占鳌头 · 领先 +${Math.round(lead)}`, `👑 #1 · Leads +${Math.round(lead)}`))
          : tr('👑 当前稳居全服榜首', '👑 #1 Server Leader');
        gapBadge = lbEl('span', { class: 'lb-gap-chip is-crown lb-num' }, leadTxt);
      } else if (prevRowForMe) {
        const rawDiff = Math.max(0, Number(prevRowForMe.value) - Number(row.value));
        const unitTxt = state.board === 'biggest'
          ? `${rawDiff.toFixed(2)} kg`
          : state.board === 'species'
            ? tr(`${Math.max(1, Math.round(rawDiff))} 种`, `${Math.max(1, Math.round(rawDiff))} sp`)
            : tr(`${Math.max(1, Math.round(rawDiff))} 尾`, `${Math.max(1, Math.round(rawDiff))} fish`);
        gapBadge = lbEl(
          'span',
          { class: 'lb-gap-chip lb-num' },
          rawDiff === 0
            ? tr('⚡ 与上一名并列 · 再进一竿即反超', '⚡ Tied with rank above')
            : tr(`距上一名差 ${unitTxt}`, `${unitTxt} behind #${prevRowForMe.rank}`)
        );
      }
    }

    const numSpan = lbEl('span', { class: 'lb-num' }, '0');
    lbAnimateNumber(numSpan, row.value, state.board === 'biggest' ? 'kg' : 0, 420, Math.min(idx, 12) * 32);

    const unitLabel = state.board === 'biggest'
      ? 'kg'
      : state.board === 'species'
        ? tr('种', 'sp')
        : tr('尾', 'fish');

    const fishDetail = state.board === 'biggest' && row.species
      ? lbEl('span', { class: 'lb-fish-sub' }, `· ${spName(row.species)}${row.cm ? ` (${row.cm} cm)` : ''}`)
      : null;
    const statusChip = lbEl(
      'span',
      { class: `lb-status-chip ${row.online ? 'on' : ''}`.trim() },
      row.online ? tr('🟢 在线', '🟢 Online') : tr('离线', 'Offline')
    );

    const barFill = lbEl('i', {
      class: 'lb-bar-fill',
      style: { '--p': pctVal.toFixed(2), '--p-cur': '0', '--i': String(idx) }
    });

    const triggerVisit = (ev) => {
      if (ev) ev.stopPropagation();
      sfx.click();
      openPond(isMe ? null : row.user);
    };

    const visitBtn = lbEl(
      'button',
      {
        type: 'button',
        class: 'lb-visit-btn',
        title: isMe
          ? tr('回到自家鱼塘查看藏鱼', 'Return to your own pond')
          : tr(`去「${row.name}」的鱼塘串门看真鱼`, `Visit ${row.name}'s pond`),
        onclick: triggerVisit
      },
      isMe ? tr('🏡 自家鱼塘', '🏡 My Pond') : tr('🏡 串门看他的鱼塘', '🏡 Visit Pond')
    );

    const rowNode = lbEl(
      'div',
      {
        class: `lb-race-row ${tierCls} ${isMe ? 'is-me' : ''}`.trim(),
        style: { '--i': String(idx) },
        role: 'button',
        tabindex: '0',
        onclick: triggerVisit,
        onkeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerVisit(e);
          }
        }
      },
      lbEl('span', { class: 'lb-rank-badge lb-num' }, medal),
      lbEl(
        'div',
        { class: 'lb-bar-col' },
        lbEl(
          'div',
          { class: 'lb-row-meta' },
          lbEl('span', { class: 'lb-angler-name' }, row.name),
          statusChip,
          isMe ? lbEl('span', { class: 'lb-me-chip' }, tr('✦ 我', '✦ Me')) : null,
          fishDetail,
          gapBadge
        ),
        lbEl('div', { class: 'lb-bar-track' }, barFill)
      ),
      lbEl(
        'div',
        { class: 'lb-val-col' },
        lbEl('div', { class: 'lb-val-main' }, numSpan, lbEl('span', { class: 'lb-val-unit' }, unitLabel)),
        visitBtn
      )
    );

    return { rowNode, barFill, pctVal };
  };

  /* ---- 2. Load & Paint Racing Bars ---- */
  async function loadAndPaintRace() {
    const myToken = ++renderToken;
    stageWrap.innerHTML = '';
    stageWrap.appendChild(lbEl('div', { class: 'so-loading' }, tr('正在同步全服榜单…', 'Loading live leaderboard…')));

    const reqBody = {
      board: state.board,
      scope: state.scope,
      page: state.page,
      size: 10,
      boardMode: state.boardMode || 'public',
      ...(state.board === 'biggest' && state.species ? { species: state.species } : {})
    };
    const r = await api('board', reqBody);
    if (myToken !== renderToken || !stageWrap.isConnected) return;

    stageWrap.innerHTML = '';
    if (!r.ok) {
      stageWrap.appendChild(lbEl('p', { class: 'note' }, errText(r)));
      return;
    }

    const d = r.data;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const userObj = currentUser();

    // Determine global peak for bar scaling (fetch page 0 top value if currently on page > 0)
    let peakVal = rows.length ? Math.max(...rows.map((x) => Number(x.value) || 0)) : 1;
    if (state.page > 0) {
      const topRes = await api('board', { ...reqBody, page: 0, size: 5 });
      if (myToken !== renderToken || !stageWrap.isConnected) return;
      if (topRes.ok && topRes.data && topRes.data.rows && topRes.data.rows[0]) {
        peakVal = Math.max(peakVal, Number(topRes.data.rows[0].value) || peakVal);
      }
    }
    if (d.me && Number(d.me.value) > peakVal) peakVal = Number(d.me.value);

    // Find exact rank-above neighbor for "距上一名差 X.XX kg" even if `me` is at top of page > 0 or off-page
    let meAboveRow = null;
    if (userObj && d.me && d.me.rank > 1) {
      const idxInPage = rows.findIndex((x) => x.user === userObj.id);
      if (idxInPage > 0) {
        meAboveRow = rows[idxInPage - 1];
      } else if (state.page === 0 && rows.length > 0 && d.me.rank === rows.length + 1) {
        meAboveRow = rows[rows.length - 1];
      } else {
        const targetIdx = Math.max(0, d.me.rank - 2);
        const nbPage = Math.floor(targetIdx / 5);
        const nbRes = await api('board', { ...reqBody, page: nbPage, size: 5 });
        if (myToken !== renderToken || !stageWrap.isConnected) return;
        if (nbRes.ok && nbRes.data && Array.isArray(nbRes.data.rows)) {
          meAboveRow = nbRes.data.rows[targetIdx % 5] || rows[rows.length - 1] || null;
        }
      }
    }

    const fillsToReveal = [];
    if (!rows.length) {
      stageWrap.appendChild(lbEl(
        'p',
        { class: 'note' },
        state.board === 'biggest' && state.species
          ? tr(`全服暂未有人钓上「${spName(state.species)}」，快抛竿抢占全服首杀鱼王！`, `No ${spName(state.species)} landed on the server yet—claim the #1 spot!`)
          : tr('这一栏还没有人上榜，快去抛第一竿吧！', 'Nobody on this board yet—cast a line to take #1!')
      ));
    } else {
      const secondRow = rows.length > 1 ? rows[1] : null;
      rows.forEach((x, idx) => {
        const prev = userObj && x.user === userObj.id
          ? (idx > 0 ? rows[idx - 1] : meAboveRow)
          : null;
        const built = buildRaceRow(x, idx, peakVal, prev, secondRow);
        stageWrap.appendChild(built.rowNode);
        fillsToReveal.push(built);
      });
    }

    // Pagination bar
    const pages = Math.max(1, Math.ceil((d.count || 0) / (d.size || 10)));
    stageWrap.appendChild(lbEl(
      'div',
      { class: 'so-pager' },
      lbEl('button', {
        class: 'btn',
        disabled: state.page <= 0,
        onclick: () => {
          sfx.click();
          state.page = Math.max(0, state.page - 1);
          loadAndPaintRace();
        }
      }, '‹'),
      lbEl('span', { class: 'lb-num' }, `${state.page + 1} / ${pages}`),
      lbEl('button', {
        class: 'btn',
        disabled: state.page >= pages - 1,
        onclick: () => {
          sfx.click();
          state.page = Math.min(pages - 1, state.page + 1);
          loadAndPaintRace();
        }
      }, '›')
    ));

    // Own standing pinned card (always visible if signed in & not already visible on current page, or summary)
    const meOnCurrentPage = Boolean(userObj && rows.some((x) => x.user === userObj.id));
    if (userObj) {
      if (d.me && !meOnCurrentPage) {
        const builtMe = buildRaceRow(d.me, rows.length + 1, peakVal, meAboveRow, null);
        fillsToReveal.push(builtMe);
        stageWrap.appendChild(lbEl(
          'div',
          { class: 'lb-mine-box' },
          lbEl('div', { class: 'lb-mine-head' },
            lbEl('span', {}, tr('📍 你的当前全服排位', '📍 Your Global Standing')),
            lbEl('span', { class: 'lb-num' }, tr(`共 ${d.count} 人上榜`, `${d.count} anglers ranked`))),
          builtMe.rowNode
        ));
      } else if (!d.me) {
        stageWrap.appendChild(lbEl(
          'p',
          { class: 'note so-mine' },
          tr('你还没有登上这个分榜，抛竿上鱼即可实时冲榜！', 'You are not on this board yet—land a catch to enter!')
        ));
      }
    } else {
      stageWrap.appendChild(lbEl(
        'p',
        { class: 'note so-mine' },
        tr('登录账号后可高亮显示自己的排位与距上一名差距。', 'Sign in to highlight your own rank and gap to the next angler.')
      ));
    }

    if (state.scope === 'week') {
      stageWrap.appendChild(lbEl(
        'p',
        { class: 'note' },
        tr('本周榜单从周一 00:00（北京时间）算起。', 'Weekly boards reset Monday 00:00 (Beijing time).')
      ));
    }

    // Trigger clip-path racing reveal on next frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const item of fillsToReveal) {
          item.barFill.style.setProperty('--p-cur', item.pctVal.toFixed(2));
        }
      });
    });
  }

  /* ---- 3. PB vs Server Record Skyline Comparison Strip ---- */
  async function renderSkylineSection() {
    skylineHost.innerHTML = '';
    const card = lbEl('div', { class: 'lb-skyline-card' });
    const domBadge = lbEl('span', { class: 'lb-dom-pill lb-num' }, tr('对比加载中…', 'Loading…'));
    const head = lbEl(
      'div',
      {
        class: 'lb-skyline-head',
        onclick: () => {
          sfx.click();
          state.showSkyline = !state.showSkyline;
          skyBtn.className = `lb-sky-toggle ${state.showSkyline ? 'is-on' : ''}`.trim();
          renderSkylineSection();
        }
      },
      lbEl(
        'div',
        { class: 'lb-skyline-title' },
        '📊 ',
        tr('鱼种纪录对比图（我的最佳 PB vs 全服最高纪录）', 'Species Record Skyline (My PB vs Server Best)'),
        domBadge
      ),
      lbEl(
        'div',
        { class: 'lb-skyline-legend' },
        lbEl('span', { class: 'lb-leg-item' }, lbEl('i', { class: 'lb-leg-swatch pb' }), tr('我的最佳 PB', 'My Best PB')),
        lbEl('span', { class: 'lb-leg-item' }, lbEl('i', { class: 'lb-leg-swatch srv' }), tr('全服最高纪录', 'Server Record')),
        lbEl('span', {}, state.showSkyline ? '▾' : '▸')
      )
    );
    card.appendChild(head);
    skylineHost.appendChild(card);

    if (!state.showSkyline) {
      domBadge.textContent = tr('点击展开双柱天际线', 'Click to expand');
      return;
    }

    const skyBody = lbEl('div', { class: 'lb-skyline-body' },
      lbEl('div', { class: 'so-loading' }, tr('正在拉取代表鱼种天际线…', 'Fetching species skyline…')));
    card.appendChild(skyBody);

    const cacheKey = `${state.scope}:${state.boardMode || 'public'}:${(currentUser() && currentUser().id) || 0}`;
    const nowMs = Date.now();
    let skyItems = null;

    if (_skylineCache.key === cacheKey && _skylineCache.items && (nowMs - _skylineCache.at) < 20000) {
      skyItems = _skylineCache.items;
    } else {
      const validSpecies = LB_SKYLINE_SPECIES.filter((s) => SPECIES[s.id]);
      const results = await Promise.all(
        validSpecies.map(async (s) => {
          const res = await api('board', {
            board: 'biggest',
            scope: state.scope,
            species: s.id,
            page: 0,
            size: 5,
            boardMode: state.boardMode || 'public'
          });
          const topRow = res.ok && res.data && res.data.rows && res.data.rows[0] ? res.data.rows[0] : null;
          const meRow = res.ok && res.data && res.data.me ? res.data.me : null;
          const localPb = lbGetMyLocalSpeciesPb(s.id);
          const myKg = Math.max(state.scope === 'all' ? localPb : 0, meRow ? Number(meRow.value) || 0 : 0);
          const srvKg = topRow ? Number(topRow.value) || 0 : 0;
          return {
            ...s,
            myKg,
            srvKg,
            holder: topRow ? topRow.name : ''
          };
        })
      );
      skyItems = results;
      _skylineCache.key = cacheKey;
      _skylineCache.at = nowMs;
      _skylineCache.items = results;
    }

    if (!skyBody.isConnected) return;
    skyBody.innerHTML = '';

    let crownCount = 0;
    const grid = lbEl('div', { class: 'lb-skyline-grid' });
    const towerReveals = [];

    skyItems.forEach((item, idx) => {
      const refCeil = Math.max(item.srvKg, item.myKg, lbTheoreticalMaxKg(item.id) * 0.55, 0.5);
      const pbPct = item.myKg > 0 ? clamp((item.myKg / refCeil) * 100, 12, 100) : 0;
      const srvPct = item.srvKg > 0 ? clamp((item.srvKg / refCeil) * 100, 12, 100) : 0;
      const isCrown = item.myKg > 0 && item.myKg >= item.srvKg - 0.005;
      if (isCrown) crownCount++;

      const domRatio = item.srvKg > 0
        ? Math.min(100, Math.round((item.myKg / item.srvKg) * 100))
        : (item.myKg > 0 ? 100 : 0);

      const pctBadgeText = isCrown
        ? '👑 100%'
        : item.myKg > 0
          ? `${domRatio}%`
          : '—';

      const pbFill = lbEl('i', {
        class: 'lb-tower-fill is-pb',
        style: { '--h-cur': '0', '--i': String(idx) }
      });
      const srvFill = lbEl('i', {
        class: 'lb-tower-fill is-srv',
        style: { '--h-cur': '0', '--i': String(idx) }
      });

      towerReveals.push({ pbFill, pbPct, srvFill, srvPct });

      const tip = tr(
        `${spName(item.id)}\n我的 PB：${item.myKg > 0 ? lbFmtKg(item.myKg) + ' kg' : '暂无'}\n全服最高：${item.srvKg > 0 ? lbFmtKg(item.srvKg) + ' kg (' + item.holder + ')' : '虚位以待'}\n点击切换查看该鱼种排行榜`,
        `${spName(item.id)}\nMy PB: ${item.myKg > 0 ? lbFmtKg(item.myKg) + ' kg' : 'None'}\nServer Record: ${item.srvKg > 0 ? lbFmtKg(item.srvKg) + ' kg (' + item.holder + ')' : 'Open'}\nClick to filter board by this species`
      );

      grid.appendChild(lbEl(
        'div',
        {
          class: `lb-sky-col ${isCrown ? 'is-crown' : ''}`.trim(),
          title: tip,
          onclick: () => {
            sfx.click();
            state.board = 'biggest';
            state.species = item.id;
            state.page = 0;
            renderLeaderboardViz({
              body, state, boards, api, ping, refreshMe, isOnline, currentUser, errText, openPond, showBoardModeToggle, zh
            });
          }
        },
        lbEl('span', { class: 'lb-sky-pct lb-num' }, pctBadgeText),
        lbEl(
          'div',
          { class: 'lb-sky-towers' },
          lbEl('div', { class: 'lb-tower-slot' }, pbFill),
          lbEl('div', { class: 'lb-tower-slot' }, srvFill)
        ),
        lbEl('div', { class: 'lb-sky-sp' }, `${item.icon}${zh() ? item.shortZh : item.shortEn}`),
        lbEl(
          'div',
          { class: 'lb-sky-nums lb-num' },
          lbEl('b', {}, item.myKg > 0 ? `${lbFmtKg(item.myKg)}` : '0.0'),
          lbEl('span', {}, item.srvKg > 0 ? `/ ${lbFmtKg(item.srvKg)}kg` : tr('/ 待破', '/ open'))
        )
      ));
    });

    domBadge.textContent = tr(
      `已制霸 ${crownCount} / ${skyItems.length} 鱼种`,
      `Leading ${crownCount} / ${skyItems.length} species`
    );
    skyBody.appendChild(grid);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const t of towerReveals) {
          t.pbFill.style.setProperty('--h-cur', t.pbPct.toFixed(1));
          t.srvFill.style.setProperty('--h-cur', t.srvPct.toFixed(1));
        }
      });
    });
  }

  await Promise.all([loadAndPaintRace(), renderSkylineSection()]);
}

/**
 * Renders the top Pond Directory Ecology Overview Micro-Dashboard
 * (pulsing online count, total registered anglers, server pond fish & banquet stats).
 */
export function renderPondsEcoHeader({
  online,
  totalUsers,
  onlineUsers,
  realPonds = [],
  refreshBtn,
  zh
}) {
  lbInjectStyles();
  const tr = (a, b) => (zh() ? a : b);

  const totalAlive = realPonds.reduce((acc, p) => acc + (Number(p.alive) || 0), 0);
  const totalDishes = realPonds.reduce((acc, p) => acc + (Number(p.dishes) || 0), 0);

  const onlineNumEl = lbEl('span', { class: 'lb-eco-val lb-num' }, '0');
  const totalNumEl = lbEl('span', { class: 'lb-eco-val lb-num' }, '0');
  const aliveNumEl = lbEl('span', { class: 'lb-eco-val lb-num' }, '0');

  if (online) {
    lbAnimateNumber(onlineNumEl, onlineUsers, 0, 420, 0);
    lbAnimateNumber(totalNumEl, totalUsers, 0, 420, 40);
    lbAnimateNumber(aliveNumEl, totalAlive, 0, 420, 80);
  } else {
    onlineNumEl.textContent = '—';
    totalNumEl.textContent = '—';
    aliveNumEl.textContent = '0';
  }

  const kpis = lbEl(
    'div',
    { class: 'lb-eco-kpis' },
    lbEl(
      'div',
      { class: 'lb-eco-kpi' },
      lbEl('i', { class: `lb-pulse-dot ${online ? '' : 'is-off'}`.trim() }),
      lbEl(
        'div',
        {},
        onlineNumEl,
        lbEl('div', { class: 'lb-eco-lbl' }, tr('当前在线钓友', 'Online Anglers'))
      )
    ),
    lbEl(
      'div',
      { class: 'lb-eco-kpi' },
      lbEl('span', { style: { fontSize: '16px' } }, '🌐'),
      lbEl(
        'div',
        {},
        totalNumEl,
        lbEl('div', { class: 'lb-eco-lbl' }, tr('全服注册总人数', 'Registered Total'))
      )
    ),
    lbEl(
      'div',
      { class: 'lb-eco-kpi' },
      lbEl('span', { style: { fontSize: '16px' } }, '🐟'),
      lbEl(
        'div',
        {},
        aliveNumEl,
        lbEl(
          'div',
          { class: 'lb-eco-lbl' },
          totalDishes > 0
            ? tr(`全服在塘活鱼 · 🍲 ${totalDishes} 道热菜`, `Pond Fish · 🍲 ${totalDishes} Dishes`)
            : tr('全服在塘活鱼总数', 'Total Live Pond Fish')
        )
      )
    )
  );

  return lbEl('div', { class: 'lb-eco-dash' }, kpis, refreshBtn || null);
}

/**
 * Renders a mini Fish Stock Richness progress bar inside each Angler Pond Card.
 */
export function renderPondRichnessMeter({ pond, idx = 0, zh }) {
  lbInjectStyles();
  const tr = (a, b) => (zh() ? a : b);
  const alive = Number(pond.alive) || 0;
  const guarded = Number(pond.guarded) || 0;
  const speciesCount = Number(pond.speciesCount) || 0;
  const maxPondCap = 40;
  const pctFill = alive > 0 ? clamp((alive / maxPondCap) * 100, 9, 100) : 0;

  const fillEl = lbEl('i', {
    class: `lb-pond-meter-fill ${alive >= 12 ? 'is-rich' : ''}`.trim(),
    style: { '--p-cur': '0', '--i': String(idx) }
  });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      fillEl.style.setProperty('--p-cur', pctFill.toFixed(1));
    });
  });

  return lbEl(
    'div',
    { class: 'lb-pond-meter-wrap' },
    lbEl(
      'div',
      { class: 'lb-pond-meter-top lb-num' },
      lbEl('span', {}, tr(`🌊 藏鱼丰度 ${alive}/${maxPondCap} 尾`, `🌊 Pond Richness ${alive}/${maxPondCap}`)),
      lbEl(
        'span',
        {},
        speciesCount > 0
          ? tr(`🛡️ ${guarded} 护 · 📖 图鉴 ${speciesCount} 种`, `🛡️ ${guarded} guard · 📖 ${speciesCount} sp`)
          : tr(`🛡️ ${guarded} 尾保护中`, `🛡️ ${guarded} guarded`)
      )
    ),
    lbEl('div', { class: 'lb-pond-meter-track' }, fillEl)
  );
}
