/* Unified 3A Top-Center Frosted-Glass Fight Cockpit (#fishbar).
   Inspired by Ghost of Tsushima, Sekiro, Monster Hunter Wilds & Call of the Wild: The Angler.
   - Rock-solid top-center coordinate: ZERO dynamic obstacle dodging, ZERO shake animations, ZERO height jitter.
   - Tier 1 (Always-Visible Slim Strip, ~74px): Method & Hookset pills, Boss Name + Trophy Rank + Feel Weight,
     live Distance pill, [操控 H ▾] toggle pill, recessed Boss Stamina Bar (with delayed champagne ghost trail
     & 28% landing diamond tick), and precision damped Line Tension & Drag Gauge + calm 1-line action cue.
   - Tier 2 (Collapsible Tactical Operation Frame, OPEN BY DEFAULT (veterans may fold via [H])): Dark-glass &
     champagne-gold Chronograph Tension Dial, Counter-Pull Rod Steering Horizon + 5-method Tactical
     Sub-Instrument, and live-illuminated 3A Keycap Operation Matrix. Zero GC allocations in the hot loop. */

import * as THREE from 'three';
import { clamp, damp, bus } from './core_slimshi.js';
import { SPECIES, SPECIALS } from './content_slimshi.js';
import { profile, save, formatWeightKg } from './profile_slimshi.js';
import { normalizeControlSchemeSlimshi } from './inputmode_slimshi.js';

const NS = 'http://www.w3.org/2000/svg';
const _projV = new THREE.Vector3();

function currentControlScheme(game) {
  const raw = game && game.controlMode && game.controlMode.effectiveScheme
    ? game.controlMode.effectiveScheme()
    : ((game && game.input && game.input.touch) ? 'touch' : 'kbmouse');
  return normalizeControlSchemeSlimshi(raw);
}

function fightRowCopy(game, noDrag, canLand, landTool, lang) {
  const Z = lang !== 'en';
  const scheme = currentControlScheme(game);
  const landLabel = canLand
    ? (landTool === 'harpoon'
      ? (Z ? '鱼叉' : 'Harpoon')
      : landTool === 'gaff'
        ? (Z ? '搭钩' : 'Gaff')
        : landTool === 'swing'
          ? (Z ? '飞鱼' : 'Swing')
          : landTool === 'ice'
            ? (Z ? '起鱼' : 'Lift')
            : (Z ? '抄网' : 'Net'))
    : (Z ? '起鱼' : 'Land');
  if (scheme === 'keyboard') {
    return [
      ['J', noDrag ? (Z ? '立竿控鱼' : 'Lift Rod') : (Z ? '收线' : 'Reel')],
      ['K', Z ? '顶竿' : 'Pump'],
      ['Q / E', Z ? '泄力' : 'Drag'],
      ['A / D', Z ? '侧拉' : 'Steer'],
      ['Space', landLabel]
    ];
  }
  if (scheme === 'mouse') {
    return [
      [Z ? '按住左键' : 'Hold LMB', noDrag ? (Z ? '立竿控鱼' : 'Lift Rod') : (Z ? '收线' : 'Reel')],
      [Z ? '按住右键' : 'Hold RMB', Z ? '顶竿' : 'Pump'],
      [Z ? '拖滑条' : 'Drag Slider', Z ? '泄力' : 'Drag'],
      [Z ? '移鼠标' : 'Move Mouse', Z ? '侧拉' : 'Steer'],
      [Z ? '点右下圆钮' : 'Tap Big Button', landLabel]
    ];
  }
  if (scheme === 'touch') {
    return [
      [Z ? '左摇杆' : 'Left Stick', noDrag ? (Z ? '立竿控鱼' : 'Lift Rod') : (Z ? '反拉/瞄准' : 'Steer / Aim')],
      [Z ? '右大键' : 'Big Key', noDrag ? (Z ? '稳住竿身' : 'Hold Rod') : (Z ? '收线' : 'Reel')],
      [Z ? '副键' : 'Aux Key', Z ? '抽竿/顶竿' : 'Pump / Twitch'],
      [Z ? '滑条' : 'Sliders', Z ? '速比/泄力/钓深' : 'Gear / Drag / Depth'],
      [Z ? '金色大键' : 'Gold Key', landLabel]
    ];
  }
  return [
    [Z ? '左键 / J' : 'LMB / J', noDrag ? (Z ? '立竿控鱼' : 'Lift Rod') : (Z ? '收线' : 'Reel')],
    [Z ? '右键 / K' : 'RMB / K', Z ? '顶竿' : 'Pump'],
    ['Q / E', Z ? '泄力' : 'Drag'],
    [Z ? '鼠标 / WASD' : 'Mouse / WASD', Z ? '侧拉' : 'Steer'],
    ['Space', landLabel]
  ];
}

// 200° watchmaker chronograph arc: 0 = slack, 1 = rated line breaking strength
const A0 = Math.PI * 1.06, A1 = -Math.PI * 0.06, CX = 110, CY = 102, R = 82;
const ang = (v) => A0 + (A1 - A0) * clamp(v, 0, 1);
const pt = (v, r) => [CX + Math.cos(ang(v)) * r, CY - Math.sin(ang(v)) * r];
const arc = (v0, v1, r) => {
  const [x0, y0] = pt(v0, r), [x1, y1] = pt(v1, r);
  const large = Math.abs(ang(v1) - ang(v0)) > Math.PI ? 1 : 0;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

const MODE_PILLS = {
  tai:  { zh: '台钓', en: 'Pole' },
  lure: { zh: '路亚', en: 'Lure' },
  sea:  { zh: '远海', en: 'Sea' },
  fly:  { zh: '飞蝇', en: 'Fly' },
  ice:  { zh: '冰钓', en: 'Ice' },
  hand: { zh: '冰捯', en: 'Hand' }
};

function setTxt(el, s) {
  if (el._t !== s) { el.textContent = s; el._t = s; }
}
function setCls(el, c) {
  if (el._c !== c) {
    if (typeof el.className === 'string') el.className = c;
    else el.setAttribute('class', c);
    el._c = c;
  }
}
function setAttr(el, k, v) {
  const key = '_a_' + k;
  if (el[key] !== v) { el.setAttribute(k, v); el[key] = v; }
}
function setDisp(el, show) {
  const v = show ? '' : 'none';
  if (el._d !== v) { el.style.display = v; el._d = v; }
}
function setWidthPct(el, pct) {
  const q = Math.round(clamp(pct, 0, 100) * 10) * 0.1;
  if (el._wp !== q) { el.style.width = `${q.toFixed(1)}%`; el._wp = q; }
}
function setLeftPct(el, pct) {
  const q = Math.round(clamp(pct, 0, 100) * 10) * 0.1;
  if (el._lp !== q) { el.style.left = `${q.toFixed(1)}%`; el._lp = q; }
}

function isTypingTarget(el) {
  if (!el) return false;
  if (el instanceof HTMLInputElement) {
    return el.type !== 'range' && el.type !== 'button' && el.type !== 'checkbox' && el.type !== 'radio';
  }
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el.isContentEditable) return true;
  const tn = el.tagName;
  return tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT';
}

export function createFightHud(h, game) {
  const zh = () => !profile.settings || profile.settings.lang !== 'en';
  const getOpsExpanded = () => !(profile && profile.settings && profile.settings.fightHudOpsOpen === false);

  if (typeof document !== 'undefined' && !document.getElementById('fida-fighthud-ext')) {
    const st = document.createElement('style');
    st.id = 'fida-fighthud-ext';
    st.textContent = `
      /* ========== Legacy #fight retired cleanly into unified #fishbar ========== */
      html body #ui #hud #fight {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }

      /* ========== Unified 3A Top-Center Dark-Obsidian & Moonlight Frosted Glass ========== */
      html body #ui #hud #fishbar {
        box-sizing: border-box;
        padding: 6px 14px 7px !important;
        border-radius: 16px !important;
        background: linear-gradient(180deg, rgba(10, 19, 26, 0.46) 0%, rgba(7, 14, 20, 0.34) 100%) !important;
        backdrop-filter: blur(22px) saturate(145%) !important;
        -webkit-backdrop-filter: blur(22px) saturate(145%) !important;
        border: 1px solid rgba(240, 224, 190, 0.22) !important;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
        color: #f6f2e8 !important;
        text-align: left !important;
        pointer-events: none !important;
        contain: layout style;
        transform: translate3d(0, 0, 0) !important;
        animation: none !important;
        transition: opacity .22s ease, border-color .22s ease, box-shadow .22s ease !important;
      }
      html body #ui #hud #fishbar::before {
        content: '';
        position: absolute;
        left: 16%;
        right: 16%;
        top: 0;
        height: 1px;
        background: linear-gradient(90deg, transparent, rgba(248, 226, 178, 0.42), transparent);
        pointer-events: none;
      }
      html body #ui #hud #fishbar:not(.on) {
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      html body #ui #hud #fishbar.on {
        opacity: 1 !important;
        visibility: visible !important;
      }
      html body #ui #hud #fishbar.controls-only {
        opacity: 1 !important;
        visibility: visible !important;
        pointer-events: auto !important;
      }
      html body #ui #hud #fishbar.controls-only .fb-head,
      html body #ui #hud #fishbar.controls-only .bar-wrap,
      html body #ui #hud #fishbar.controls-only .fh-tension-strip,
      html body #ui #hud #fishbar.controls-only .fh-ops-drawer {
        display: none !important;
      }
      html body #ui #hud.revealing #fishbar,
      html body #ui #hud.modal-open #fishbar {
        display: none !important;
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }

      /* Optical 3A State Luminescence — ZERO shake, pure border & specular aura */
      html body #ui #hud #fishbar.surge {
        border-color: rgba(243, 207, 130, 0.42) !important;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.34), 0 0 22px rgba(243, 207, 130, 0.16), inset 0 1px 0 rgba(255, 238, 196, 0.20) !important;
      }
      html body #ui #hud #fishbar.hot {
        border-color: rgba(245, 184, 78, 0.50) !important;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.35), 0 0 24px rgba(245, 184, 78, 0.20), inset 0 1px 0 rgba(255, 232, 182, 0.22) !important;
      }
      html body #ui #hud #fishbar.crit {
        border-color: rgba(236, 78, 62, 0.66) !important;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.38), 0 0 28px rgba(236, 78, 62, 0.28), inset 0 0 18px rgba(236, 78, 62, 0.12) !important;
      }
      html body #ui #hud #fishbar.land {
        border-color: rgba(243, 207, 130, 0.56) !important;
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.34), 0 0 26px rgba(111, 227, 180, 0.20), inset 0 1px 0 rgba(255, 242, 204, 0.24) !important;
      }

      /* ---------- TIER 1: Compact Fixed-Geometry Header Row (.fb-head) ---------- */
      html body #ui #hud #fishbar .fb-head {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) !important;
        align-items: center !important;
        gap: 8px !important;
        height: 21px !important;
        min-height: 21px !important;
        max-height: 21px !important;
        overflow: visible !important;
      }
      html body #ui #hud.mobile-compact #fishbar .fb-head > * {
        display: inline-flex !important;
      }
      #hud #fishbar .fh-head-left {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        justify-self: start;
      }
      #hud #fishbar .fh-head-right {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        justify-self: end;
      }
      #hud #fishbar .mode-seal {
        display: inline-flex;
        align-items: center;
        height: 20px;
        padding: 0 8px !important;
        border-radius: 999px;
        font-family: var(--serif);
        font-size: 12px !important;
        font-weight: 700;
        letter-spacing: .04em;
        color: #f3cf82 !important;
        background: rgba(243, 207, 130, 0.12) !important;
        border: 1px solid rgba(243, 207, 130, 0.26) !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
        flex: none;
      }
      #hud #fishbar .hook-badge {
        display: inline-flex;
        align-items: center;
        height: 20px;
        padding: 0 7.5px !important;
        border-radius: 999px;
        font-family: var(--serif);
        font-size: 12px !important;
        font-weight: 700;
        letter-spacing: .03em;
        white-space: nowrap;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        border: 1px solid rgba(255, 255, 255, 0.15) !important;
        background: rgba(255, 255, 255, 0.08) !important;
        color: #f6f2e8 !important;
        flex: none;
      }
      #hud #fishbar .hook-badge.solid {
        color: #6fe3b4 !important;
        background: rgba(54, 186, 138, 0.16) !important;
        border-color: rgba(111, 227, 180, 0.36) !important;
      }
      #hud #fishbar .hook-badge.standard {
        color: #e8eef4 !important;
        background: rgba(232, 238, 244, 0.10) !important;
        border-color: rgba(232, 238, 244, 0.22) !important;
      }
      #hud #fishbar .hook-badge.shallow {
        color: #f3cf82 !important;
        background: rgba(243, 207, 130, 0.15) !important;
        border-color: rgba(243, 207, 130, 0.36) !important;
      }

      /* Center Boss Name + Trophy Rank + Live Feel Weight */
      html body #ui #hud #fishbar .nm {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 7px !important;
        margin: 0 !important;
        min-width: 0;
        justify-self: center;
        font-family: var(--serif) !important;
        font-size: 16px !important;
        font-weight: 700 !important;
        line-height: 1.08 !important;
        letter-spacing: .03em !important;
        color: #f8f4ea !important;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.65) !important;
        white-space: nowrap;
      }
      html body #ui #hud #fishbar .nm b {
        display: inline-flex;
        align-items: center;
        height: 18px;
        padding: 0 6.5px !important;
        border-radius: 999px !important;
        font-family: var(--serif) !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        letter-spacing: .06em !important;
        color: #1b1306 !important;
        background: linear-gradient(135deg, #f8df9c 0%, #dfb056 100%) !important;
        border: 0 !important;
        box-shadow: 0 1px 6px rgba(243, 207, 130, 0.32) !important;
        transform: none !important;
        text-shadow: none !important;
        flex: none;
      }
      #hud #fishbar .nm .nm-txt {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #hud #fishbar .nm em.wt {
        font-style: normal;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        letter-spacing: 0;
        color: rgba(232, 238, 244, 0.74) !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        flex: none;
      }

      /* Right Distance Pill + Interactive [操控 H ▾] Toggle Button */
      #hud #fishbar .dist-pill {
        display: inline-flex;
        align-items: center;
        height: 20px;
        padding: 0 8px !important;
        border-radius: 999px;
        font-family: var(--sans);
        font-size: 12px !important;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: #f6f2e8 !important;
        background: rgba(255, 255, 255, 0.08) !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
        transition: background .18s ease, color .18s ease, border-color .18s ease;
        flex: none;
      }
      #hud #fishbar .dist-pill.close {
        color: #f3cf82 !important;
        background: rgba(243, 207, 130, 0.14) !important;
        border-color: rgba(243, 207, 130, 0.34) !important;
      }
      #hud #fishbar .dist-pill.ready {
        color: #6fe3b4 !important;
        background: rgba(54, 186, 138, 0.20) !important;
        border-color: rgba(111, 227, 180, 0.48) !important;
      }

      #hud #fishbar button.fh-ops-toggle {
        position: relative;
        pointer-events: auto !important;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        height: 21px;
        padding: 0 8.5px;
        border-radius: 999px;
        border: 1px solid rgba(240, 224, 190, 0.28);
        background: rgba(255, 255, 255, 0.09);
        color: #f6f2e8;
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        letter-spacing: .02em;
        line-height: 1;
        white-space: nowrap;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        transition: background .16s ease, border-color .16s ease, color .16s ease;
        flex: none;
      }
      #hud #fishbar button.fh-ops-toggle::after {
        content: '';
        position: absolute;
        inset: -8px -4px;
        border-radius: 999px;
      }
      #hud #fishbar button.fh-ops-toggle:hover {
        background: rgba(243, 207, 130, 0.18);
        border-color: rgba(243, 207, 130, 0.48);
        color: #fff8e6;
      }
      #hud #fishbar.fh-expanded button.fh-ops-toggle {
        background: rgba(243, 207, 130, 0.16);
        border-color: rgba(243, 207, 130, 0.50);
        color: #f3cf82;
      }

      /* ---------- Track 1: Boss Stamina Bar (.bar-wrap) ---------- */
      html body #ui #hud #fishbar .bar-wrap {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        height: 11px !important;
        margin-top: 5px !important;
        padding: 0 !important;
      }
      #hud #fishbar .fh-trk-lbl {
        width: 34px;
        flex: none;
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        color: rgba(232, 238, 244, 0.74);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
      }
      #hud #fishbar .fh-bar-slot {
        position: relative;
        flex: 1;
        min-width: 0;
        height: 8.5px;
      }
      #hud #fishbar.big .fh-bar-slot {
        height: 10px;
      }
      html body #ui #hud #fishbar .bar {
        position: absolute !important;
        inset: 0 !important;
        height: 100% !important;
        margin: 0 !important;
        border-radius: 999px !important;
        background: linear-gradient(90deg, rgba(243, 207, 130, 0.14) 0 28%, rgba(4, 10, 14, 0.54) 28% 100%) !important;
        border: 1px solid rgba(255, 255, 255, 0.12) !important;
        box-shadow: inset 0 1px 2.5px rgba(0, 0, 0, 0.62) !important;
        overflow: hidden !important;
        animation: none !important;
        transform: none !important;
      }
      html body #ui #hud #fishbar .bar::after {
        display: none !important;
      }
      #hud #fishbar .bar .ghost {
        background: linear-gradient(90deg, rgba(243, 207, 130, 0.42), rgba(255, 244, 214, 0.82)) !important;
        transition: width .12s linear;
      }
      #hud #fishbar .bar .fill {
        background: linear-gradient(90deg, #289e76 0%, #56d6a6 64%, #7ff0c4 100%) !important;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34);
        transition: width .10s linear, background .22s ease !important;
      }
      #hud #fishbar.tiring .bar .fill {
        background: linear-gradient(90deg, #c97d2e 0%, #eea94e 64%, #f8cf7d 100%) !important;
      }
      #hud #fishbar.land .bar .fill {
        background: linear-gradient(90deg, #d89e38 0%, #f5cf76 58%, #fff2c2 100%) !important;
        box-shadow: 0 0 10px rgba(243, 207, 130, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.45);
      }
      #hud #fishbar .kill-mark {
        position: absolute;
        left: 28%;
        top: -2px;
        bottom: -2px;
        width: 2px;
        margin-left: -1px;
        background: #f3cf82;
        box-shadow: 0 0 6px rgba(243, 207, 130, 0.65);
        z-index: 4;
        pointer-events: none;
      }
      #hud #fishbar .kill-mark::before {
        content: '';
        position: absolute;
        left: 50%;
        top: -2px;
        width: 5px;
        height: 5px;
        transform: translateX(-50%) rotate(45deg);
        background: #f3cf82;
        box-shadow: 0 0 4px rgba(0, 0, 0, 0.6);
      }
      #hud #fishbar .kill-mark i {
        position: absolute;
        left: 6px;
        top: 50%;
        transform: translateY(-50%);
        font-style: normal;
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
        letter-spacing: .02em;
        color: rgba(255, 246, 220, 0.88);
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.88);
        white-space: nowrap;
      }
      #hud #fishbar .kill-mark.passed {
        background: #6fe3b4;
        box-shadow: 0 0 7px rgba(111, 227, 180, 0.72);
      }
      #hud #fishbar .kill-mark.passed::before {
        background: #6fe3b4;
      }
      #hud #fishbar .kill-mark.passed i {
        color: #9ef7d4;
      }
      #hud #fishbar .fh-trk-val {
        width: 44px;
        flex: none;
        text-align: right;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: rgba(232, 238, 244, 0.78);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
      }
      #hud #fishbar .fh-trk-val.jade { color: #6fe3b4; font-family: var(--serif); }
      #hud #fishbar .fh-trk-val.gold { color: #f3cf82; }
      #hud #fishbar .fh-trk-val.coral { color: #ff7b6b; }

      /* ---------- Track 2: Unified Line Tension & Drag Gauge (.fh-tension-strip) ---------- */
      #hud #fishbar .fh-tension-strip {
        margin-top: 4px;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      #hud #fishbar .fh-ten-bar-row {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 8px;
      }
      #hud #fishbar .fh-ten-slot {
        position: relative;
        flex: 1;
        min-width: 0;
        height: 5.5px;
      }
      #hud #fishbar .fh-ten-track {
        position: absolute;
        inset: 0;
        border-radius: 999px;
        background: rgba(4, 10, 14, 0.54);
        border: 1px solid rgba(255, 255, 255, 0.10);
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.58);
        overflow: hidden;
      }
      #hud #fishbar .fh-ten-sweet {
        position: absolute;
        left: 25%;
        width: 47%;
        top: 0;
        bottom: 0;
        background: rgba(111, 227, 180, 0.10);
        pointer-events: none;
      }
      #hud #fishbar .fh-ten-fill {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 0;
        border-radius: 999px;
        background: linear-gradient(90deg, #2ca67c, #6fe3b4);
        transition: width .07s linear, background .16s ease;
      }
      #hud #fishbar .fh-ten-fill.warn {
        background: linear-gradient(90deg, #d89636, #f5cb70);
      }
      #hud #fishbar .fh-ten-fill.crit {
        background: linear-gradient(90deg, #de4a38, #ff7b6b);
        box-shadow: 0 0 8px rgba(255, 104, 88, 0.55);
      }
      #hud #fishbar .fh-drag-tick {
        position: absolute;
        top: -2px;
        bottom: -2px;
        width: 2px;
        margin-left: -1px;
        border-radius: 1px;
        background: #f3cf82;
        box-shadow: 0 0 4px rgba(243, 207, 130, 0.65);
        z-index: 3;
        pointer-events: none;
        transition: left .12s ease;
      }
      #hud #fishbar .fh-drag-tick.slip {
        background: #ffe6a3;
        box-shadow: 0 0 8px rgba(255, 222, 132, 0.95);
      }

      /* Fixed 18px Inline Telemetry + Calm 1-Line Action Cue Row */
      #hud #fishbar .fh-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        height: 18px !important;
        min-height: 18px !important;
        max-height: 18px !important;
        overflow: hidden;
      }
      #hud #fishbar .fh-ten-meta {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: rgba(232, 238, 244, 0.74);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
      }
      #hud #fishbar .fh-ten-meta b {
        color: #f6f2e8;
        font-weight: 700;
      }
      #hud #fishbar .fh-ten-meta em {
        font-style: normal;
        color: rgba(232, 238, 244, 0.68);
      }
      #hud #fishbar .fh-ten-meta em.slip {
        color: #f3cf82;
        font-weight: 700;
      }
      html body #ui #hud #fishbar .tag {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        height: 18px !important;
        min-height: 18px !important;
        max-height: 18px !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        border-radius: 0 !important;
        background: transparent !important;
        box-shadow: none !important;
        animation: none !important;
        display: flex !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 5px !important;
        font-family: var(--serif) !important;
        font-size: 13px !important;
        font-weight: 600 !important;
        line-height: 18px !important;
        color: rgba(246, 242, 232, 0.90) !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.62) !important;
        overflow: hidden !important;
        white-space: nowrap !important;
      }
      #hud #fishbar .tag .arrow {
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        color: #f3cf82 !important;
        flex: none;
      }
      #hud #fishbar .tag .txt {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
      }
      #hud #fishbar.run .tag .txt { color: #f3cf82 !important; }
      #hud #fishbar.tiring .tag .txt { color: #6fe3b4 !important; }
      #hud #fishbar.hot .tag .txt { color: #f5c66b !important; }
      #hud #fishbar.crit .tag .txt,
      #hud #fishbar.snag-warn .tag .txt { color: #ff7b6b !important; font-weight: 700 !important; }
      #hud #fishbar.land .tag .txt { color: #f3cf82 !important; font-weight: 700 !important; }
      html body #ui #hud #fishbar .tag kbd.cap {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 16px !important;
        padding: 0 6px !important;
        border-radius: 4px !important;
        font-family: var(--sans) !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        line-height: 1 !important;
        color: #191205 !important;
        background: linear-gradient(180deg, #fae29f, #dfad4e) !important;
        border: 0 !important;
        box-shadow: 0 1px 4px rgba(243, 207, 130, 0.35) !important;
        text-shadow: none !important;
        flex: none;
      }
      html body #ui #hud #fishbar .tag kbd.cap:empty {
        display: none !important;
      }
      #hud #fishbar .fh-reelbox-slot {
        display: none;
        margin-top: 7px;
        padding-top: 7px;
        border-top: 1px solid rgba(240, 224, 190, 0.13);
        pointer-events: auto !important;
      }
      #hud #fishbar.has-reelbox .fh-reelbox-slot {
        display: block;
      }
      #hud #fishbar.controls-only.has-reelbox .fh-reelbox-slot {
        margin-top: 0;
        padding-top: 0;
        border-top: 0;
      }
      #hud #fishbar #reelbox {
        pointer-events: auto !important;
        justify-content: flex-start;
        width: 100%;
        max-width: 100%;
        padding: 6px 10px;
        border-radius: 14px;
        background: linear-gradient(180deg, rgba(10, 19, 26, 0.44), rgba(7, 14, 20, 0.30));
        backdrop-filter: blur(20px) saturate(140%);
        -webkit-backdrop-filter: blur(20px) saturate(140%);
        border: 1px solid rgba(240, 224, 190, 0.16);
        box-shadow: inset 0 1px 0 rgba(255,255,255,.07);
      }
      #hud #fishbar #reelbox .rb-lbl,
      #hud #fishbar #reelbox .rb-val {
        color: #f6f2e8 !important;
      }
      #hud #fishbar #reelbox .rb-step,
      #hud #fishbar #reelbox .rb-slider::-webkit-slider-runnable-track,
      #hud #fishbar #reelbox .rb-slider::-moz-range-track,
      #hud #fishbar #reelbox kbd.hud-kbd {
        background: rgba(255, 255, 255, 0.08) !important;
        border-color: rgba(240, 224, 190, 0.26) !important;
        color: #f6f2e8 !important;
      }
      #hud #fishbar #reelbox .rb-step:active,
      #hud #fishbar #reelbox kbd.hud-kbd.is-pressed {
        background: linear-gradient(180deg, #fae29f 0%, #dfad4e 100%) !important;
        color: #191205 !important;
        box-shadow: none !important;
      }
      #hud #fishbar #reelbox .rb-slider::-webkit-slider-thumb,
      #hud #fishbar #reelbox .rb-slider::-moz-range-thumb {
        background: #f3cf82 !important;
        border-color: rgba(255,255,255,.85) !important;
      }

      /* ========== TIER 2: Collapsible 3A Frosted Tactical Operation Frame (.fh-ops-drawer) ========== */
      #hud #fishbar .fh-ops-drawer {
        display: none !important;
      }
      #hud #fishbar.fh-expanded .fh-ops-drawer {
        display: grid !important;
        grid-template-columns: 138px minmax(0, 1fr) 152px;
        gap: 9px;
        margin-top: 8px;
        padding-top: 9px;
        border-top: 1px solid rgba(240, 224, 190, 0.13);
        align-items: stretch;
      }
      #hud #fishbar .fh-panel {
        background: rgba(4, 10, 15, 0.40);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 11px;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
        min-width: 0;
      }

      /* Col 1: Precision Chronograph Tension & Drag Dial */
      #hud #fishbar .fh-col-dial {
        padding: 6px 8px 6px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: space-between;
        gap: 3px;
        pointer-events: none;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
      }
      #hud #fishbar.fh-expanded .fh-col-dial {
        pointer-events: auto;
        cursor: ew-resize;
      }
      #hud #fishbar.fh-expanded .fh-col-dial.is-nodrag {
        pointer-events: none;
        cursor: default;
      }
      #hud #fishbar .fh-drag-readout {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        width: 100%;
        min-height: 24px;
        flex: none;
      }
      #hud #fishbar .fh-drag-pct {
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: #f3cf82;
        line-height: 1;
        white-space: nowrap;
        min-width: 4.6em;
        text-align: center;
      }
      #hud #fishbar button.fh-drag-step {
        pointer-events: auto !important;
        cursor: pointer;
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        min-width: 24px;
        height: 24px;
        min-height: 24px;
        padding: 0;
        margin: 0;
        border-radius: 7px;
        border: 1px solid rgba(240, 224, 190, 0.32);
        background: rgba(255, 255, 255, 0.10);
        color: #f6f2e8;
        font-family: var(--sans);
        font-size: 16px;
        font-weight: 700;
        line-height: 1;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
      }
      #hud #fishbar button.fh-drag-step:active {
        background: rgba(243, 207, 130, 0.28);
        border-color: rgba(243, 207, 130, 0.55);
        color: #191205;
      }
      #hud #fishbar .fh-dial-svg {
        display: block;
        width: 122px;
        height: 64px;
        overflow: visible;
      }
      #hud #fishbar .fh-dial-svg .drag-mark {
        transition: opacity .16s ease, filter .16s ease;
      }
      #hud #fishbar .fh-dial-svg .drag-mark.slipping {
        filter: drop-shadow(0 0 5px rgba(243, 207, 130, 0.85));
      }
      #hud #fishbar .fh-dial-num {
        font-family: var(--sans);
        font-size: 13px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: #f6f2e8;
        line-height: 1.1;
        white-space: nowrap;
      }
      #hud #fishbar .fh-dial-num small {
        font-size: 12px;
        font-weight: 500;
        color: rgba(232, 238, 244, 0.65);
        margin-left: 2px;
      }
      #hud #fishbar .fh-spool-row {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 5px;
      }
      #hud #fishbar .fh-spool-lbl {
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: rgba(232, 238, 244, 0.68);
        white-space: nowrap;
      }
      #hud #fishbar .fh-spool-bar {
        flex: 1;
        height: 4px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.10);
        overflow: hidden;
      }
      #hud #fishbar .fh-spool-bar > i {
        display: block;
        height: 100%;
        width: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #3fb88c, #7be6bc);
        transition: width .12s linear;
      }
      #hud #fishbar .fh-spool-bar.low > i {
        background: linear-gradient(90deg, #e08b3e, #ff6e5c);
      }

      /* Col 2: Counter-Pull Steering Horizon + 5-Method Tactical Sub-Instrument */
      #hud #fishbar .fh-col-tac {
        padding: 6px 10px 7px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 6px;
      }
      #hud #fishbar .steer-compass {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      #hud #fishbar .steer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        height: 15px;
      }
      #hud #fishbar .steer-title {
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        letter-spacing: .02em;
        color: rgba(232, 238, 244, 0.76);
        white-space: nowrap;
      }
      #hud #fishbar .steer-cue {
        font-style: normal;
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 700;
        color: #f3cf82;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #hud #fishbar .steer-compass.good .steer-cue {
        color: #6fe3b4;
      }
      #hud #fishbar .steer-track {
        position: relative;
        height: 22px;
        border-radius: 11px;
        background: rgba(3, 8, 12, 0.58);
        border: 1px solid rgba(255, 255, 255, 0.10);
        overflow: hidden;
      }
      #hud #fishbar .steer-track::before {
        content: '';
        position: absolute;
        left: 50%;
        top: 3px;
        bottom: 3px;
        width: 1px;
        background: rgba(255, 255, 255, 0.18);
        z-index: 1;
      }
      #hud #fishbar .target-zone {
        position: absolute;
        top: 2px;
        bottom: 2px;
        width: 44%;
        border-radius: 9px;
        background: rgba(68, 198, 146, 0.16);
        border: 1px dashed rgba(111, 227, 180, 0.52);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1;
        transition: left .16s cubic-bezier(.22,1,.36,1), background .16s ease, border-color .16s ease;
      }
      #hud #fishbar .target-zone.left-side { left: 2.5%; }
      #hud #fishbar .target-zone.right-side { left: 53.5%; }
      #hud #fishbar .target-zone .tz-lbl {
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 700;
        color: rgba(111, 227, 180, 0.90);
        white-space: nowrap;
        pointer-events: none;
      }
      #hud #fishbar .steer-compass.good .target-zone {
        border-style: solid;
        border-color: rgba(111, 227, 180, 0.82);
        background: rgba(68, 198, 146, 0.28);
      }
      #hud #fishbar .fish-cur {
        position: absolute;
        top: 50%;
        transform: translate(-50%, -50%);
        padding: 0 5px;
        height: 16px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: rgba(232, 138, 62, 0.28);
        border: 1px solid rgba(245, 178, 96, 0.65);
        color: #ffdba0;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
        z-index: 2;
        white-space: nowrap;
        transition: left .11s linear;
        pointer-events: none;
      }
      #hud #fishbar .rod-cur {
        position: absolute;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 20px;
        height: 18px;
        border-radius: 9px;
        display: grid;
        place-items: center;
        background: rgba(248, 244, 234, 0.94);
        border: 1.5px solid #f3cf82;
        color: #101b24;
        font-size: 12px;
        font-weight: 800;
        z-index: 3;
        transition: left .06s linear, border-color .14s ease, box-shadow .14s ease;
        pointer-events: none;
      }
      #hud #fishbar .steer-compass.good .rod-cur {
        border-color: #6fe3b4;
        box-shadow: 0 0 8px rgba(111, 227, 180, 0.65);
      }

      /* Mode Sub-Instrument inside Col 2 */
      #hud #fishbar .fh-sub-box {
        padding-top: 5px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      #hud #fishbar .m-mod { display: flex; flex-direction: column; gap: 4px; }
      #hud #fishbar .m-mod.hidden { display: none !important; }
      #hud #fishbar .m-kv {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        height: 15px;
      }
      #hud #fishbar .m-kv .k {
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        color: rgba(232, 238, 244, 0.72);
        white-space: nowrap;
      }
      #hud #fishbar .m-kv .v {
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: #f6f2e8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #hud #fishbar .m-kv .v.jade { color: #6fe3b4; }
      #hud #fishbar .m-kv .v.warn { color: #f3cf82; }
      #hud #fishbar .m-kv .v.danger { color: #ff7b6b; }

      #hud #fishbar .m-bar {
        position: relative;
        height: 6px;
        border-radius: 999px;
        background: rgba(3, 8, 12, 0.56);
        border: 1px solid rgba(255, 255, 255, 0.09);
        overflow: hidden;
      }
      #hud #fishbar .m-bar > i {
        display: block;
        height: 100%;
        width: 0;
        border-radius: 999px;
        background: linear-gradient(90deg, #32a87e, #6fe3b4);
        transition: width .10s linear;
      }
      #hud #fishbar .m-bar.tai-bow > i {
        background: linear-gradient(90deg, #36b488 0%, #8cd974 66%, #eea248 86%, #ea5542 100%);
      }
      #hud #fishbar .m-bar .red-zone {
        position: absolute;
        right: 0;
        top: 0;
        bottom: 0;
        width: 22%;
        background: rgba(236, 78, 62, 0.22);
        border-left: 1px solid rgba(255, 123, 107, 0.55);
        pointer-events: none;
      }
      #hud #fishbar .stair-wrap {
        display: inline-flex;
        align-items: flex-end;
        gap: 3px;
        height: 13px;
      }
      #hud #fishbar .stair-wrap i {
        width: 6px;
        border-radius: 1.5px;
        background: rgba(255, 255, 255, 0.14);
      }
      #hud #fishbar .stair-wrap i.s1 { height: 4px; }
      #hud #fishbar .stair-wrap i.s2 { height: 6px; }
      #hud #fishbar .stair-wrap i.s3 { height: 8.5px; }
      #hud #fishbar .stair-wrap i.s4 { height: 11px; }
      #hud #fishbar .stair-wrap i.s5 { height: 13px; }
      #hud #fishbar .stair-wrap i.on {
        background: linear-gradient(180deg, #f8df9c, #d99f3c);
      }

      #hud #fishbar .sea-alt-track,
      #hud #fishbar .ice-bore-track {
        position: relative;
        height: 15px;
        border-radius: 8px;
        background: rgba(3, 8, 12, 0.58);
        border: 1px solid rgba(255, 255, 255, 0.10);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 7px;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 600;
        color: rgba(232, 238, 244, 0.72);
        overflow: hidden;
      }
      #hud #fishbar .sea-alt-fill {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 0;
        background: linear-gradient(90deg, rgba(56, 152, 214, 0.24), rgba(111, 227, 180, 0.30));
        border-right: 1.5px solid #6fe3b4;
        pointer-events: none;
      }
      #hud #fishbar .sea-alt-fish,
      #hud #fishbar .ice-bore-fish {
        position: absolute;
        top: 50%;
        left: 20%;
        transform: translate(-50%, -50%);
        font-size: 12px;
        line-height: 1;
        z-index: 2;
        pointer-events: none;
        transition: left .14s linear;
      }
      #hud #fishbar .sea-beats {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 5px;
      }
      #hud #fishbar .sea-beat {
        text-align: center;
        padding: 1.5px 5px;
        border-radius: 6px;
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        color: rgba(232, 238, 244, 0.62);
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.07);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #hud #fishbar .sea-beat.on-lift {
        color: #f3cf82;
        background: rgba(243, 207, 130, 0.16);
        border-color: rgba(243, 207, 130, 0.42);
      }
      #hud #fishbar .sea-beat.on-wind {
        color: #6fe3b4;
        background: rgba(54, 186, 138, 0.18);
        border-color: rgba(111, 227, 180, 0.44);
      }
      #hud #fishbar .fly-sweet-bar {
        position: relative;
        height: 8px;
        border-radius: 999px;
        background: rgba(3, 8, 12, 0.58);
        border: 1px solid rgba(255, 255, 255, 0.10);
        overflow: hidden;
      }
      #hud #fishbar .fly-sweet-zone {
        position: absolute;
        left: 15%;
        width: 53%;
        top: 0;
        bottom: 0;
        background: rgba(111, 227, 180, 0.22);
        border-left: 1px dashed rgba(111, 227, 180, 0.65);
        border-right: 1px dashed rgba(243, 207, 130, 0.68);
      }
      #hud #fishbar .fly-sweet-pip {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 4px;
        margin-left: -2px;
        border-radius: 2px;
        background: #f8f4ea;
        transition: left .09s linear;
      }
      #hud #fishbar .fly-sweet-pip.hot { background: #ff7b6b; }

      /* Col 3: Illuminated 3A Keycap Operation Matrix */
      #hud #fishbar .fh-col-keys {
        padding: 6px 8px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 3px;
      }
      #hud #fishbar .fh-krow {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        height: 18px;
        padding: 0 3px;
        border-radius: 6px;
        transition: background .12s ease;
      }
      #hud #fishbar .fh-krow.muted {
        opacity: 0.42;
      }
      #hud #fishbar .fh-krow.ready .fh-klbl {
        color: #6fe3b4;
        font-weight: 700;
      }
      #hud #fishbar .fh-krow.ready .fh-kcap {
        border-color: rgba(111, 227, 180, 0.56);
        color: #6fe3b4;
      }
      #hud #fishbar .fh-kcap {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 48px;
        height: 16px;
        padding: 0 5px;
        border-radius: 4px;
        font-family: var(--sans);
        font-size: 12px;
        font-weight: 700;
        letter-spacing: .01em;
        color: #e8eef4;
        background: rgba(255, 255, 255, 0.09);
        border: 1px solid rgba(240, 224, 190, 0.24);
        box-shadow: 0 1px 0 rgba(0, 0, 0, 0.45);
        white-space: nowrap;
        transition: background .09s ease, color .09s ease, border-color .09s ease, box-shadow .09s ease;
        flex: none;
      }
      #hud #fishbar .fh-klbl {
        font-family: var(--serif);
        font-size: 12px;
        font-weight: 600;
        color: rgba(232, 238, 244, 0.78);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #hud #fishbar .fh-krow.lit {
        background: rgba(243, 207, 130, 0.12);
      }
      #hud #fishbar .fh-krow.lit .fh-kcap {
        background: linear-gradient(180deg, #fae29f 0%, #dfad4e 100%);
        border-color: #ffeab0;
        color: #191205;
        box-shadow: 0 0 10px rgba(243, 207, 130, 0.52);
      }
      #hud #fishbar .fh-krow.lit .fh-klbl {
        color: #f8e3a6;
        font-weight: 700;
      }

      /* ---------- Responsive Refinements (Compact / Portrait / Mobile) ---------- */
      @media (max-width: 960px) {
        #hud #fishbar.fh-expanded .fh-ops-drawer {
          grid-template-columns: 122px minmax(0, 1fr);
        }
        #hud #fishbar .fh-col-keys {
          grid-column: 1 / -1;
          flex-direction: row;
          flex-wrap: wrap;
          gap: 4px 8px;
        }
        #hud #fishbar .fh-krow {
          flex: 1 1 auto;
        }
      }
      #hud.coarse #fishbar.fh-expanded .fh-ops-drawer {
        grid-template-columns: 118px minmax(0, 1fr);
      }
      #hud.coarse:not(.mobile-compact) #fishbar .fh-col-keys {
        display: flex !important;
      }
      #hud.coarse.mobile-compact #fishbar .fh-col-keys {
        display: none !important;
      }
      html body #ui #hud.narrow #fishbar,
      html body #ui #hud.portrait #fishbar,
      html body #ui #hud.mobile-compact #fishbar {
        padding: 6px 10px 7px !important;
        border-radius: 13px !important;
      }
      html body #ui #hud.narrow #fishbar .fb-head,
      html body #ui #hud.portrait #fishbar .fb-head,
      html body #ui #hud.mobile-compact #fishbar .fb-head {
        height: 20px !important;
        min-height: 20px !important;
        max-height: 20px !important;
        gap: 4px !important;
      }
      html body #ui #hud.narrow #fishbar .nm,
      html body #ui #hud.portrait #fishbar .nm,
      html body #ui #hud.mobile-compact #fishbar .nm {
        font-size: 16px !important;
        gap: 4px !important;
      }
      html body #ui #hud.mobile-compact #fishbar .hook-badge,
      html body #ui #hud.mobile-compact #fishbar .nm em.wt,
      html body #ui #hud.mobile-compact #fishbar .fh-trk-val {
        display: none !important;
      }
      html body #ui #hud.mobile-compact #fishbar .mode-seal,
      html body #ui #hud.mobile-compact #fishbar .dist-pill {
        font-size: 12px !important;
        height: 18px !important;
        padding: 0 6px !important;
      }
      html body #ui #hud.mobile-compact #fishbar button.fh-ops-toggle {
        height: 18px;
        padding: 0 6.5px;
        font-size: 12px;
      }
      html body #ui #hud.mobile-compact #fishbar .fh-trk-lbl {
        width: 28px;
        font-size: 12px;
      }
      html body #ui #hud.mobile-compact #fishbar .bar-wrap {
        margin-top: 4px !important;
        height: 9px !important;
        gap: 5px !important;
      }
      html body #ui #hud.mobile-compact #fishbar .fh-tension-strip {
        margin-top: 3px;
        gap: 2.5px;
      }
      html body #ui #hud.mobile-compact #fishbar .fh-meta-row {
        height: 15px !important;
        min-height: 15px !important;
        max-height: 15px !important;
        gap: 6px;
      }
      html body #ui #hud.mobile-compact #fishbar .fh-ten-meta {
        font-size: 12px;
      }
      html body #ui #hud.mobile-compact #fishbar .tag {
        font-size: 12px !important;
        height: 15px !important;
        min-height: 15px !important;
        max-height: 15px !important;
        line-height: 15px !important;
      }
      html body #ui #hud.mobile-compact #fishbar #reelbox {
        padding: 4px 6px;
        gap: 4px 6px;
      }
      html body #ui #hud.mobile-compact #fishbar #reelbox .rb-step {
        min-width: 24px;
        width: 24px;
        height: 24px;
      }
      html body #ui #hud.mobile-compact #fishbar #reelbox .rb-slider {
        min-width: 46px;
        width: 46px;
        height: 24px;
      }
      html body #ui #hud.mobile-compact #fishbar #reelbox .rb-lbl {
        font-size: 12px;
      }
      html body #ui #hud.mobile-compact #fishbar #reelbox .rb-val {
        font-size: 12px;
      }
    `;
    document.head.appendChild(st);
  }

  /* ---------- TIER 1 DOM: Boss & Tension Strip ---------- */
  const modeSealEl = h('span', { class: 'mode-seal' });
  const hookBadgeEl = h('span', { class: 'hook-badge' });
  const headLeft = h('div', { class: 'fh-head-left' }, modeSealEl, hookBadgeEl);

  const nmBadgeEl = h('b');
  const nmTextEl = h('span', { class: 'nm-txt' });
  const nmWtEl = h('em', { class: 'wt' });
  const nmEl = h('div', { class: 'nm' }, nmBadgeEl, nmTextEl, nmWtEl);

  const distPillEl = h('span', { class: 'dist-pill' });
  const opsToggleBtn = h('button', {
    type: 'button',
    class: 'fh-ops-toggle tiny-ok',
    'aria-expanded': getOpsExpanded() ? 'true' : 'false'
  });
  const headRight = h('div', { class: 'fh-head-right' }, distPillEl, opsToggleBtn);
  const fbHead = h('div', { class: 'fb-head' }, headLeft, nmEl, headRight);

  // Track 1: Boss Stamina Bar (.bar-wrap)
  const stamLblEl = h('span', { class: 'fh-trk-lbl' });
  const ghostBarEl = h('i', { class: 'ghost' });
  const fillBarEl = h('i', { class: 'fill' });
  const killLblEl = h('i');
  const killMarkEl = h('span', { class: 'kill-mark' }, killLblEl);
  const barSlot = h('div', { class: 'fh-bar-slot' },
    h('div', { class: 'bar' }, ghostBarEl, fillBarEl),
    killMarkEl
  );
  const stamValEl = h('span', { class: 'fh-trk-val' });
  const barWrap = h('div', { class: 'bar-wrap' }, stamLblEl, barSlot, stamValEl);

  // Track 2: Unified Line Tension & Drag Gauge (.fh-tension-strip)
  const tenLblEl = h('span', { class: 'fh-trk-lbl' });
  const tenFillEl = h('i', { class: 'fh-ten-fill' });
  const dragTickEl = h('span', { class: 'fh-drag-tick' });
  const tenSlot = h('div', { class: 'fh-ten-slot' },
    h('div', { class: 'fh-ten-track' }, h('span', { class: 'fh-ten-sweet' }), tenFillEl),
    dragTickEl
  );
  const tenPctEl = h('span', { class: 'fh-trk-val' });
  const tenBarRow = h('div', { class: 'fh-ten-bar-row' }, tenLblEl, tenSlot, tenPctEl);

  const tenMainNumEl = h('b');
  const tenDragSubEl = h('em');
  const tenReserveSubEl = h('span');
  const tenMetaEl = h('div', { class: 'fh-ten-meta' }, tenMainNumEl, tenDragSubEl, tenReserveSubEl);

  const arrowEl = h('span', { class: 'arrow' });
  const tagTxtEl = h('span', { class: 'txt' });
  const keyCapEl = h('kbd', { class: 'cap land' });
  const tagRow = h('div', { class: 'tag' }, arrowEl, tagTxtEl, keyCapEl);

  const metaRow = h('div', { class: 'fh-meta-row' }, tenMetaEl, tagRow);
  const tensionStrip = h('div', { class: 'fh-tension-strip' }, tenBarRow, metaRow);
  const reelboxSlot = h('div', { class: 'fh-reelbox-slot' });

  /* ---------- TIER 2 DOM: Collapsible 3A Tactical Operation Drawer ---------- */
  // Col 1: Dark-Glass & Champagne-Gold SVG Chronograph Dial
  const dial = document.createElementNS(NS, 'svg');
  dial.setAttribute('viewBox', '0 0 220 116');
  dial.setAttribute('class', 'fh-dial-svg');
  let ticks = '';
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const major = i % 5 === 0 || i === 14 || i === 17;
    const r0 = major ? 67.5 : 71.5, r1 = 76.5;
    const [x0, y0] = pt(u, r0), [x1, y1] = pt(u, r1);
    const col = i >= 17
      ? 'rgba(255,123,107,.88)'
      : i >= 14
        ? 'rgba(243,207,130,.85)'
        : `rgba(232,238,244,${major ? 0.62 : 0.24})`;
    ticks += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${col}" stroke-width="${major ? 1.7 : 1.0}" stroke-linecap="round"/>`;
  }
  const initNeedleDeg = (-ang(0) * 180 / Math.PI).toFixed(1);
  dial.innerHTML = `
    <defs>
      <linearGradient id="fh3a-safe" x1="0%" y1="100%" x2="72%" y2="0%">
        <stop offset="0%" stop-color="#2ca67c"/>
        <stop offset="100%" stop-color="#6fe3b4"/>
      </linearGradient>
      <linearGradient id="fh3a-warn" x1="0%" y1="0%" x2="100%" y2="40%">
        <stop offset="0%" stop-color="#d89636"/>
        <stop offset="100%" stop-color="#f5cb70"/>
      </linearGradient>
      <linearGradient id="fh3a-crit" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#de4a38"/>
        <stop offset="100%" stop-color="#ff7b6b"/>
      </linearGradient>
      <linearGradient id="fh3a-gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fae29f"/>
        <stop offset="55%" stop-color="#dfad4e"/>
        <stop offset="100%" stop-color="#9e7020"/>
      </linearGradient>
    </defs>
    <path d="${arc(0, 1, 90)}" stroke="rgba(240,224,190,.20)" stroke-width="0.9" stroke-dasharray="1.5 3.5" fill="none"/>
    <path d="${arc(0, 1, R)}" stroke="rgba(255,255,255,.10)" stroke-width="8.5" fill="none" stroke-linecap="round"/>
    <path d="${arc(0, 0.72, R)}" stroke="url(#fh3a-safe)" stroke-width="8.5" fill="none" stroke-linecap="round" opacity=".82"/>
    <path d="${arc(0.72, 0.86, R)}" stroke="url(#fh3a-warn)" stroke-width="8.5" fill="none" opacity=".88"/>
    <path d="${arc(0.86, 1, R)}" stroke="url(#fh3a-crit)" stroke-width="8.5" fill="none" stroke-linecap="round" opacity=".92"/>
    <path class="live" d="${arc(0, 0.002, R)}" stroke="#f3cf82" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    ${ticks}
    <g class="drag-mark">
      <line x1="0" y1="2" x2="0" y2="14" stroke="#f3cf82" stroke-width="1.3" stroke-dasharray="2 1.5"/>
      <path d="M0 2 L-4.8 -7 L0 -5.2 L4.8 -7 Z" fill="url(#fh3a-gold)" stroke="rgba(16,24,32,.8)" stroke-width="0.6"/>
    </g>
    <g class="needle-grp" transform="translate(${CX},${CY}) rotate(${initNeedleDeg})">
      <path d="M-11 0 L-3 -2.1 L52 -1.2 L70 0 L52 1.2 L-3 2.1 Z" fill="#f8f4ea"/>
      <circle cx="0" cy="0" r="6" fill="url(#fh3a-gold)"/>
      <circle cx="0" cy="0" r="2.2" fill="#141e28"/>
    </g>`;

  const liveArcEl = dial.querySelector('.live');
  const dragMarkEl = dial.querySelector('.drag-mark');
  const needleGrpEl = dial.querySelector('.needle-grp');

  const dialNumMain = h('span');
  const dialNumSub = h('small');
  const dialNum = h('div', { class: 'fh-dial-num' }, dialNumMain, dialNumSub);
  const dragMinusBtn = h('button', { type: 'button', class: 'fh-drag-step tiny-ok', 'aria-label': 'drag minus' }, '−');
  const dragPlusBtn = h('button', { type: 'button', class: 'fh-drag-step tiny-ok', 'aria-label': 'drag plus' }, '+');
  const dragPctEl = h('span', { class: 'fh-drag-pct' });
  const dragReadout = h('div', { class: 'fh-drag-readout tiny-ok' }, dragMinusBtn, dragPctEl, dragPlusBtn);
  const spoolLblEl = h('span', { class: 'fh-spool-lbl' });
  const spoolFillEl = h('i');
  const spoolBarEl = h('span', { class: 'fh-spool-bar' }, spoolFillEl);
  const spoolRow = h('div', { class: 'fh-spool-row' }, spoolLblEl, spoolBarEl);
  const colDial = h('div', { class: 'fh-panel fh-col-dial' }, dial, dragReadout, dialNum, spoolRow);

  // Col 2: Counter-Pull Rod Steering Horizon + Mode Sub-Instrument
  const steerTitle = h('span', { class: 'steer-title' });
  const steerCue = h('em', { class: 'steer-cue' });
  const targetLbl = h('span', { class: 'tz-lbl' });
  const targetZone = h('div', { class: 'target-zone left-side' }, targetLbl);
  const fishCur = h('span', { class: 'fish-cur' }, '🐟▸');
  const rodCur = h('span', { class: 'rod-cur' }, '◈');
  const steerCompass = h('div', { class: 'steer-compass' },
    h('div', { class: 'steer-head' }, steerTitle, steerCue),
    h('div', { class: 'steer-track' }, targetZone, fishCur, rodCur)
  );

  // 5 Mode Tactical Sub-Instruments
  const taiBowLbl = h('span', { class: 'k' });
  const taiBowVal = h('span', { class: 'v' });
  const taiBowFill = h('i');
  const modTai = h('div', { class: 'm-mod hidden' },
    h('div', { class: 'm-kv' }, taiBowLbl, taiBowVal),
    h('div', { class: 'm-bar tai-bow' }, taiBowFill, h('span', { class: 'red-zone' }))
  );

  const lureGearLbl = h('span', { class: 'k' });
  const gearBars = [1, 2, 3, 4, 5].map((k) => h('i', { class: `s${k}` }));
  const lureStateLbl = h('span', { class: 'k' });
  const lureStateVal = h('span', { class: 'v' });
  const modLure = h('div', { class: 'm-mod hidden' },
    h('div', { class: 'm-kv' }, lureGearLbl, h('span', { class: 'stair-wrap' }, ...gearBars)),
    h('div', { class: 'm-kv' }, lureStateLbl, lureStateVal)
  );

  const seaAltFill = h('i', { class: 'sea-alt-fill' });
  const seaAltLeft = h('span');
  const seaAltRight = h('span');
  const seaAltFish = h('span', { class: 'sea-alt-fish' }, '🐟▸');
  const seaBeat1 = h('span', { class: 'sea-beat' });
  const seaBeat2 = h('span', { class: 'sea-beat' });
  const modSea = h('div', { class: 'm-mod hidden' },
    h('div', { class: 'sea-alt-track' }, seaAltFill, seaAltLeft, seaAltRight, seaAltFish),
    h('div', { class: 'sea-beats' }, seaBeat1, seaBeat2)
  );

  const flySweetLbl = h('span', { class: 'k' });
  const flySweetVal = h('span', { class: 'v' });
  const flySweetPip = h('i', { class: 'fly-sweet-pip' });
  const modFly = h('div', { class: 'm-mod hidden' },
    h('div', { class: 'm-kv' }, flySweetLbl, flySweetVal),
    h('div', { class: 'fly-sweet-bar' }, h('span', { class: 'fly-sweet-zone' }), flySweetPip)
  );

  const iceDistLbl = h('span', { class: 'k' });
  const iceDistVal = h('span', { class: 'v' });
  const iceLeftLbl = h('span');
  const iceRightLbl = h('span');
  const iceFishCur = h('span', { class: 'ice-bore-fish' }, '🐟▸');
  const modIce = h('div', { class: 'm-mod hidden' },
    h('div', { class: 'm-kv' }, iceDistLbl, iceDistVal),
    h('div', { class: 'ice-bore-track' }, iceLeftLbl, iceRightLbl, iceFishCur)
  );

  const subBox = h('div', { class: 'fh-sub-box' }, modTai, modLure, modSea, modFly, modIce);
  const colTac = h('div', { class: 'fh-panel fh-col-tac' }, steerCompass, subBox);

  // Col 3: Illuminated 3A Keycap Operation Matrix
  const mkKeyRow = () => {
    const capEl = h('span', { class: 'fh-kcap' });
    const lblEl = h('span', { class: 'fh-klbl' });
    const rowEl = h('div', { class: 'fh-krow' }, capEl, lblEl);
    return { rowEl, capEl, lblEl };
  };
  const kReel = mkKeyRow();
  const kPump = mkKeyRow();
  const kDrag = mkKeyRow();
  const kSteer = mkKeyRow();
  const kLand = mkKeyRow();
  const colKeys = h('div', { class: 'fh-panel fh-col-keys' },
    kReel.rowEl, kPump.rowEl, kDrag.rowEl, kSteer.rowEl, kLand.rowEl
  );

  const opsDrawer = h('div', { class: 'fh-ops-drawer' }, colDial, colTac, colKeys);

  const fishbar = h('div', {
    id: 'fishbar',
    class: getOpsExpanded() ? 'fh-expanded' : ''
  }, fbHead, barWrap, tensionStrip, reelboxSlot, opsDrawer);
  // Hidden compatibility stub for #fight so ui_slimshi.js references stay 100% intact with zero floating box
  const card = h('div', { id: 'fight', 'aria-hidden': 'true' });
  const edge = h('div', { id: 'dangeredge' });

  /* ---------- Interactive Toggle Pill + KeyH Shortcut ---------- */
  const syncToggleVisuals = () => {
    const exp = getOpsExpanded();
    const Z = zh();
    const isTouch = !!(game && game.input && game.input.touch);
    fishbar.classList.toggle('fh-expanded', exp);
    setAttr(opsToggleBtn, 'aria-expanded', exp ? 'true' : 'false');
    const lbl = exp
      ? (isTouch ? (Z ? '收起 ▴' : 'Hide ▴') : (Z ? '收起 [H] ▴' : 'Hide [H] ▴'))
      : (isTouch ? (Z ? '展开操控 ▾' : 'Expand Ops ▾') : (Z ? '展开操控 [H] ▾' : 'Expand Ops [H] ▾'));
    setTxt(opsToggleBtn, lbl);
  };

  const toggleOpsExpanded = () => {
    const next = !getOpsExpanded();
    if (profile && profile.settings) {
      profile.settings.fightHudOpsOpen = next;
    }
    try { save(); } catch (_) {}
    syncToggleVisuals();
  };

  for (const evName of ['pointerdown', 'mousedown', 'touchstart']) {
    opsToggleBtn.addEventListener(evName, (e) => { e.stopPropagation(); }, { passive: true });
  }
  opsToggleBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleOpsExpanded();
  });

  const fightDragFrac = () => {
    const m = game && game.mode;
    const f = m && m.fight;
    if (!f || f.dragKg == null) return 0.45;
    return clamp(f.dragKg / Math.max(0.1, f.lineKg || 9), 0.15, 0.90);
  };
  const setFightDragFrac = (frac, { hint = false } = {}) => {
    const m = game && game.mode;
    const f = m && m.fight;
    if (!f || f.dragKg == null || !game.modeId) return;
    const d1 = clamp(frac, 0.15, 0.90);
    profile.drag = { ...(profile.drag || {}), [game.modeId]: d1 };
    const lk = f.lineKg || 9;
    const dKg = clamp(lk * d1, lk * 0.15, lk * 0.90);
    f.dragKg = dKg;
    if (typeof m.drag === 'number') m.drag = dKg;
    try { save(); } catch (_) {}
    bus.emit('drag-change');
    if (hint) bus.emit('hint', 'drag-set');
  };
  const stepFightDrag = (dir) => {
    setFightDragFrac(fightDragFrac() + dir * 0.05, { hint: true });
  };

  let dialDragPtr = null, dialDragLastX = 0, dialDragLastY = 0, dialDragMoved = false;
  const endDialDrag = (e) => {
    if (dialDragPtr == null) return;
    if (e && e.pointerId != null) {
      try { colDial.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    dialDragPtr = null;
    dialDragMoved = false;
  };
  colDial.addEventListener('pointerdown', (e) => {
    const f = game && game.mode && game.mode.fight;
    if (!f || f.dragKg == null) return;
    if (!fishbar.classList.contains('fh-expanded')) return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    dialDragPtr = e.pointerId;
    dialDragLastX = e.clientX;
    dialDragLastY = e.clientY;
    dialDragMoved = false;
    try { colDial.setPointerCapture(e.pointerId); } catch (_) {}
  });
  colDial.addEventListener('pointermove', (e) => {
    if (dialDragPtr == null || e.pointerId !== dialDragPtr) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - dialDragLastX;
    const dy = e.clientY - dialDragLastY;
    if (!dialDragMoved && Math.hypot(dx, dy) < 3) return;
    dialDragMoved = true;
    dialDragLastX = e.clientX;
    dialDragLastY = e.clientY;
    const rect = colDial.getBoundingClientRect();
    const span = Math.max(48, rect.width * 0.72);
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.62;
    const ang0 = Math.atan2(dialDragLastY - dy - cy, dialDragLastX - dx - cx);
    const ang1 = Math.atan2(e.clientY - cy, e.clientX - cx);
    let dAng = ang1 - ang0;
    if (dAng > Math.PI) dAng -= Math.PI * 2;
    if (dAng < -Math.PI) dAng += Math.PI * 2;
    const fromAng = Number.isFinite(dAng) ? dAng * 0.28 : 0;
    const fromX = dx / span;
    setFightDragFrac(fightDragFrac() + fromX * 0.55 - fromAng * 0.18);
  });
  colDial.addEventListener('pointerup', endDialDrag);
  colDial.addEventListener('pointercancel', endDialDrag);
  const bindDragStepBtn = (btn, dir) => {
    for (const evName of ['pointerdown', 'mousedown', 'touchstart']) {
      btn.addEventListener(evName, (e) => { e.stopPropagation(); }, { passive: true });
    }
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      stepFightDrag(dir);
    });
  };
  bindDragStepBtn(dragMinusBtn, -1);
  bindDragStepBtn(dragPlusBtn, +1);

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyH' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!fishbar.classList.contains('on')) return;
      if (isTypingTarget(e.target) || (typeof document !== 'undefined' && isTypingTarget(document.activeElement))) return;
      if (game && (game.photo || game.uiBlock || game.state !== 'play')) return;
      const hudEl = fishbar.parentElement;
      if (hudEl && (hudEl.classList.contains('modal-open') || hudEl.classList.contains('revealing'))) return;
      e.preventDefault();
      toggleOpsExpanded();
    });
  }

  // Pre-seed static text nodes once at boot so the first hook frame allocates zero text nodes
  {
    const Z0 = zh();
    setTxt(modeSealEl, Z0 ? '路亚' : 'Lure');
    setTxt(hookBadgeEl, Z0 ? '正口' : 'Solid');
    setTxt(nmBadgeEl, Z0 ? '大物' : 'Trophy');
    setTxt(nmTextEl, Z0 ? '水下大物' : 'Fish On');
    setTxt(distPillEl, '12.0m');
    setTxt(stamLblEl, Z0 ? '鱼体力' : 'Stam');
    setTxt(killLblEl, Z0 ? '可抄鱼' : '28%');
    setTxt(stamValEl, '100%');
    setTxt(tenLblEl, Z0 ? '线张力' : 'Load');
    setTxt(tenPctEl, '35%');
    setTxt(tenMainNumEl, '3.0 / 8.0 kg');
    setTxt(tenDragSubEl, Z0 ? '· 泄力 45%' : '· Drag 45%');
    setTxt(tenReserveSubEl, Z0 ? '· 余线 95m' : '· Spool 95m');
    setTxt(tagTxtEl, Z0 ? '稳住顶竿消耗体力 · 侧拉加速耗体' : 'Pump & counter-steer to wear down');
  }
  syncToggleVisuals();

  /* ---------- Zero-GC Hot-Loop State ---------- */
  let ghost = 1, dispV = 0, seen = false, runT = 0, landed0 = false, tired0 = false;
  let sx = null, vx = 0, feelKg = 0, onBeat = null;
  let tagHoldT = 0, heldTagTxt = '', heldArrowTxt = '';
  let lastGear = -1, lastEdgeOp = -1;

  const F = { card, fishbar, edge, reelboxSlot };
  F.onBeat = (fn) => { onBeat = fn; };
  F.hooked = (c) => { feelKg = Number(c && (c.fakeKg || c.weightKg)) || 0; };
  F.setControlDockActive = (on) => {
    fishbar.classList.toggle('controls-only', !!on);
    if (on) fishbar.classList.add('on');
  };
  F.setReelboxVisible = (on) => {
    fishbar.classList.toggle('has-reelbox', !!on);
    if (on && fishbar.classList.contains('controls-only')) fishbar.classList.add('on');
  };
  F.run = () => {
    // Pure optical border luminescence — ZERO transform / position shake!
    runT = 1.3;
  };
  F.reset = () => {
    endDialDrag();
    card.classList.remove('on', 'hot', 'crit', 'pole');
    fishbar.classList.remove('on', 'land', 'harpoon', 'gaff', 'tiring', 'run', 'big', 'hot', 'crit', 'surge', 'snag-warn');
    tagHoldT = 0; heldTagTxt = ''; heldArrowTxt = '';
    if (game && game._snagRing) game._snagRing.group.visible = false;
    edge.style.opacity = '0'; lastEdgeOp = 0;
    ghost = 1; dispV = 0; seen = false; runT = 0; landed0 = false; tired0 = false; sx = null; vx = 0;
  };

  F.update = (m, dt, W, H) => {
    const f = m && m.fight;
    const fighting = !!f && (m.state === 'fight' || m.state === 'hand') && game.state === 'play';
    if (!fighting) {
      const hasDock = fishbar.classList.contains('controls-only');
      if (!hasDock && fishbar.classList.contains('on')) F.reset();
      if (hasDock) fishbar.classList.add('on');
      return;
    }
    fishbar.classList.remove('controls-only');

    const Z = zh();
    const rawMode = game.modeId || f.rodMode || f.mode || (f.dragKg == null ? 'tai' : 'lure');
    const isIceHand = rawMode === 'ice' && (m.state === 'hand' || f.dragKg == null);
    const modeId = ['tai', 'lure', 'sea', 'fly', 'ice'].includes(rawMode) ? rawMode : (f.dragKg == null ? 'tai' : 'lure');
    const noDrag = f.dragKg == null;
    colDial.classList.toggle('is-nodrag', noDrag);
    setDisp(dragReadout, !noDrag);
    const c = f.c;
    const expanded = getOpsExpanded();
    syncToggleVisuals();

    /* ---------- 1. Smooth Damped Physics & Danger Luminescence ---------- */
    const rawV = clamp(f.tension / Math.max(0.1, f.lineKg), 0, 1.12);
    dispV = damp(dispV, rawV, 16, dt);
    const vPct = clamp(dispV, 0, 1) * 100;
    const danger = clamp((rawV - 0.72) / 0.28, 0, 1);
    const isCrit = (f.overT || 0) > 0.02 || rawV > 0.90;
    const isHot = !isCrit && rawV > 0.75;

    const edgeOp = Math.round(danger * danger * 850) / 1000;
    if (edgeOp !== lastEdgeOp) {
      lastEdgeOp = edgeOp;
      edge.style.opacity = edgeOp.toFixed(3);
    }

    /* ---------- 2. Tier 1 Header Row (.fb-head) ---------- */
    const pillObj = MODE_PILLS[isIceHand ? 'hand' : modeId] || MODE_PILLS.lure;
    setTxt(modeSealEl, Z ? pillObj.zh : pillObj.en);

    if (f.hooksetTier === 'solid') {
      setCls(hookBadgeEl, 'hook-badge solid');
      setTxt(hookBadgeEl, Z ? '死口' : 'Locked');
    } else if (f.hooksetTier === 'shallow') {
      setCls(hookBadgeEl, 'hook-badge shallow');
      setTxt(hookBadgeEl, Z ? '浅挂' : 'Shallow');
    } else {
      setCls(hookBadgeEl, 'hook-badge standard');
      setTxt(hookBadgeEl, Z ? '正口' : 'Solid');
    }

    feelKg = Number(c && (c.fakeKg || c.weightKg)) || feelKg;
    const wKg = Number(c && c.weightKg) || feelKg;
    const rar = Number(c && c.rarity) || 0;
    const isKing = c.kind === 'shiba' || rar >= 5 || wKg >= 35;
    const isGiant = !isKing && (rar >= 4 || wKg >= 10);
    const big = isKing || isGiant || rar >= 3 || wKg >= 2.5;

    if (!seen && (f.t > 1.3 || f.dist < 8 || f.behaviour === 'jump' || f.canLand)) seen = true;
    const sp = c.kind === 'fish' ? SPECIES[c.id] : null;
    const fishName = c.kind === 'fish' && seen && sp
      ? (Z ? sp.zh : sp.en)
      : c.kind === 'shiba' && seen
        ? (Z ? SPECIALS.shiba.zh : SPECIALS.shiba.en)
        : (Z ? '水下大物' : 'Fish On');

    setDisp(nmBadgeEl, big);
    if (big) {
      setTxt(nmBadgeEl, isKing ? (Z ? '鱼王' : 'King') : isGiant ? (Z ? '巨物' : 'Giant') : (Z ? '大物' : 'Trophy'));
    }
    setTxt(nmTextEl, fishName);

    const wtHint = f.t > 0.6 && feelKg > 0
      ? (feelKg >= 1 ? `~${feelKg.toFixed(1)} kg` : `~${formatWeightKg(feelKg)}`)
      : '';
    setDisp(nmWtEl, !!wtHint);
    if (wtHint) setTxt(nmWtEl, wtHint);

    const effLandDist = (f.landDist || (modeId === 'ice' ? 1.0 : 2.4)) + (f.mode === 'sea' ? 1.2 : 0);
    const remDist = Math.max(0, f.dist - effLandDist);
    if (f.canLand) {
      setCls(distPillEl, 'dist-pill ready');
      setTxt(distPillEl, Z ? `${f.dist.toFixed(1)}m · 可抄` : `${f.dist.toFixed(1)}m · Land`);
    } else {
      setCls(distPillEl, remDist < 2.5 ? 'dist-pill close' : 'dist-pill');
      setTxt(distPillEl, `${f.dist.toFixed(1)}m`);
    }

    /* ---------- 3. Tier 1 Track 1: Boss Stamina Bar ---------- */
    setTxt(stamLblEl, Z ? '鱼体力' : 'Stam');
    const st = clamp(f.stamina, 0, 1);
    ghost = Math.max(st, ghost - 0.22 * dt);
    setWidthPct(fillBarEl, st * 100);
    setWidthPct(ghostBarEl, ghost * 100);

    const killPassed = st <= 0.28;
    setCls(killMarkEl, killPassed ? 'kill-mark passed' : 'kill-mark');
    setTxt(killLblEl, Z ? '可抄鱼' : '28%');
    if (killPassed) {
      setCls(stamValEl, 'fh-trk-val jade');
      setTxt(stamValEl, Z ? '✓ 可抄' : 'Ready');
    } else {
      setCls(stamValEl, st < 0.38 ? 'fh-trk-val gold' : 'fh-trk-val');
      setTxt(stamValEl, `${Math.round(st * 100)}%`);
    }

    /* ---------- 4. Tier 1 Track 2: Unified Line Tension & Drag Gauge ---------- */
    setTxt(tenLblEl, Z ? '线张力' : 'Load');
    setWidthPct(tenFillEl, vPct);
    setCls(tenFillEl, rawV > 0.86 ? 'fh-ten-fill crit' : rawV > 0.72 ? 'fh-ten-fill warn' : 'fh-ten-fill');

    setDisp(dragTickEl, !noDrag);
    if (!noDrag) {
      const dragFrac = clamp((f.dragKg || 0) / Math.max(0.1, f.lineKg), 0.05, 0.96);
      setLeftPct(dragTickEl, dragFrac * 100);
      setCls(dragTickEl, f.paying ? 'fh-drag-tick slip' : 'fh-drag-tick');
    }

    setCls(tenPctEl, rawV > 0.86 ? 'fh-trk-val coral' : rawV > 0.72 ? 'fh-trk-val gold' : 'fh-trk-val');
    setTxt(tenPctEl, `${Math.round(vPct)}%`);

    const tStr = f.tension < 10 ? f.tension.toFixed(1) : f.tension.toFixed(0);
    const lStr = f.lineKg < 10 ? f.lineKg.toFixed(1) : Math.round(f.lineKg);
    setTxt(tenMainNumEl, `${tStr} / ${lStr} kg`);

    const remLineM = Math.max(0, f.maxDist - f.dist);
    if (noDrag) {
      const reachFrac = clamp(f.dist / Math.max(1, f.maxDist), 0, 1.08);
      const bowPct = Math.round(clamp(Math.max(rawV, (f.rodLoad || 0) * 0.85, reachFrac > 0.86 ? (reachFrac - 0.12) : 0), 0, 1) * 100);
      setCls(tenDragSubEl, bowPct > 84 ? 'slip' : '');
      setTxt(tenDragSubEl, Z ? `· 满弓 ${bowPct}%` : `· Flex ${bowPct}%`);
      setTxt(tenReserveSubEl, Z ? `· 余量 ${remLineM.toFixed(1)}m` : `· Left ${remLineM.toFixed(1)}m`);
    } else {
      const dPct = Math.round(clamp((f.dragKg || 0) / Math.max(0.1, f.lineKg), 0.15, 0.90) * 100);
      setCls(tenDragSubEl, f.paying ? 'slip' : '');
      setTxt(tenDragSubEl, f.paying
        ? (Z ? `· 泄力 ${dPct}% 滑出` : `· Drag ${dPct}% Slip`)
        : (Z ? `· 泄力 ${dPct}%` : `· Drag ${dPct}%`));
      setTxt(tenReserveSubEl, Z ? `· 余线 ${Math.round(remLineM)}m` : `· Spool ${Math.round(remLineM)}m`);
    }

    // Zero-GC screen-space fish velocity projection for directional surge cue
    if (m.fishPos && game.camera) {
      _projV.copy(m.fishPos).project(game.camera);
      const px = _projV.x * W * 0.5;
      if (sx != null) vx = vx * 0.85 + ((px - sx) / Math.max(dt, 1e-3)) * 0.15;
      sx = px;
    }

    runT = Math.max(0, runT - dt);
    tagHoldT = Math.max(0, tagHoldT - dt);
    const tiring = !f.canLand && (st < 0.34);
    const running = runT > 0 || (f.behaviour === 'run' && st > 0.25);
    const covActive = !f.canLand && (!!f.coverTarget || !!f.inCover);
    const landTool = f.canLand
      ? (modeId === 'ice' ? 'ice' : game.landingToolFor ? game.landingToolFor(c) : (game.canSwing && game.canSwing(c) ? 'swing' : 'net'))
      : null;

    let nextTag = '', nextArrow = '', nextKey = '', urgentTag = false;
    const scheme = currentControlScheme(game);
    const isTouch = scheme === 'touch';
    const isMouseOnly = scheme === 'mouse';
    const landKeyTxt = isTouch
      ? ''
      : isMouseOnly
        ? (Z ? '右键 / 圆钮' : 'RMB / Button')
        : scheme === 'keyboard'
          ? (Z ? '空格 / J' : 'Space / J')
          : (Z ? '空格' : 'Space');
    if (f.canLand) {
      if (landTool === 'harpoon') {
        nextTag = isTouch ? (Z ? '✦ 巨物翻白 · 点刺鱼叉' : '✦ Giant spent · Tap Harpoon') : isMouseOnly ? (Z ? '✦ 巨物翻白 · 右键或点圆钮投鱼叉！' : '✦ Giant spent · RMB or tap button!') : (Z ? '✦ 巨物翻白 · 按 [空格] 投鱼叉！' : '✦ Giant spent · Harpoon!');
        nextKey = landKeyTxt;
      } else if (landTool === 'gaff') {
        nextTag = isTouch ? (Z ? '✦ 大鱼靠舷 · 点下搭钩' : '✦ Close in · Tap Gaff') : isMouseOnly ? (Z ? '✦ 大鱼靠舷 · 右键或点圆钮下搭钩！' : '✦ Close in · RMB or tap button!') : (Z ? '✦ 大鱼靠舷 · 按 [空格] 下搭钩！' : '✦ Close in · Gaff!');
        nextKey = landKeyTxt;
      } else if (landTool === 'swing') {
        nextTag = isTouch ? (Z ? '✦ 乏力入圈 · 点飞鱼上岸' : '✦ Spent · Tap Swing') : isMouseOnly ? (Z ? '✦ 已入圈 · 右键或点圆钮飞鱼上岸！' : '✦ Spent · RMB or tap button!') : (Z ? '✦ 已入圈 · 按 [空格] 飞鱼上岸！' : '✦ Spent · Swing!');
        nextKey = landKeyTxt;
      } else if (landTool === 'ice') {
        nextTag = isTouch ? (Z ? '✦ 已入冰洞 · 点拎鱼上冰' : '✦ In bore · Tap Lift') : isMouseOnly ? (Z ? '✦ 鱼头入洞 · 右键或点圆钮起鱼！' : '✦ In bore · RMB or tap button!') : (Z ? '✦ 鱼头入洞 · 按 [空格] 起鱼！' : '✦ In bore · Lift!');
        nextKey = landKeyTxt;
      } else {
        nextTag = isTouch ? (Z ? '✦ 已入抄网圈 · 点击起鱼！' : '✦ In net ring · Tap Net!') : isMouseOnly ? (Z ? '✦ 已入抄网圈 · 右键或点圆钮起鱼！' : '✦ In net ring · RMB or tap button!') : (Z ? '✦ 已入抄网圈 · 按 [空格] 起鱼！' : '✦ In net ring · Land!');
        nextKey = landKeyTxt;
      }
      urgentTag = true;
    } else if (covActive) {
      const dirW = (f.coverSide || 1) < 0 ? (Z ? '往左反拉' : 'Pull Left') : (Z ? '往右反拉' : 'Pull Right');
      nextTag = Z ? `⚠ 窜向障碍 · ${dirW}顶竿脱离！` : `⚠ Near snag · ${dirW} & lift!`;
      urgentTag = true;
    } else if (rawV > 0.90) {
      nextTag = Z ? '⚠ 张力红区 · 立即松手护线！' : '⚠ Overload · Release now!';
      urgentTag = true;
    } else if (f.behaviour === 'jump') {
      nextTag = Z ? '跃水洗鳃 · 立即松手防切线' : 'Airborne jump · Release line!';
      urgentTag = true;
    } else if (modeId === 'sea' && m.dive) {
      nextTag = Z ? '⚠ 巨物钻船底 · 反侧压竿防磨断' : '⚠ Under hull · Pull opposite!';
      urgentTag = true;
    } else if (tiring) {
      nextTag = remDist > 0.1
        ? (Z ? `体力已破起鱼线 · 再收 ${remDist.toFixed(1)}m 入圈` : `Tiring · Reel ${remDist.toFixed(1)}m closer`)
        : (Z ? '体力将尽 · 稳住竿角准备起鱼' : 'Almost spent · Ready to land');
    } else if (running) {
      nextArrow = Math.abs(vx) > W * 0.02 ? (vx > 0 ? '→' : '←') : '';
      nextTag = noDrag
        ? (Z ? '发力猛冲 · 松手借竿身弹性缓冲' : 'Surging · Let blank cushion')
        : (Z ? '发力冲刺 · 顺势卸力并侧拉控头' : 'Running · Let drag work & steer');
    } else if (modeId === 'tai') {
      nextTag = Z ? '立竿满弓蓄劲 · 借弹性消耗体力' : 'Bow pole steady to drain stamina';
    } else if (modeId === 'fly') {
      nextTag = Z ? '指间轻柔控线 · 稳守翠绿甜区' : 'Feather line in emerald sweet-spot';
    } else if (modeId === 'ice') {
      nextTag = Z ? '短竿稳提领鱼 · 居中防蹭冰棱' : 'Lift steady · Keep centered in bore';
    } else {
      nextTag = Z ? '稳住顶竿消耗体力 · 侧拉加速耗体' : 'Pump & counter-steer to wear down';
    }

    if (!heldTagTxt || urgentTag || tagHoldT <= 0) {
      if (nextTag !== heldTagTxt || urgentTag) {
        heldTagTxt = nextTag;
        heldArrowTxt = nextArrow;
        tagHoldT = urgentTag ? 1.0 : 2.0;
      }
    }
    setTxt(tagTxtEl, heldTagTxt);
    setTxt(arrowEl, heldArrowTxt);
    setTxt(keyCapEl, nextKey);

    /* ---------- 5. Tier 2 Updates (Only when Tactical Drawer is Expanded!) ---------- */
    if (expanded) {
      // Col 1: Chronograph Dial + Spool Reserve
      const clampedV = Math.min(dispV, 1.02);
      const needleDeg = (-ang(clampedV) * 180 / Math.PI).toFixed(1);
      setAttr(needleGrpEl, 'transform', `translate(${CX},${CY}) rotate(${needleDeg})`);

      const arcV = Math.round(Math.max(0.002, Math.min(dispV, 1)) * 250) / 250;
      if (liveArcEl._av !== arcV) {
        liveArcEl._av = arcV;
        liveArcEl.setAttribute('d', arc(0, arcV, R));
      }
      setAttr(liveArcEl, 'stroke', rawV > 0.86 ? '#ff7b6b' : rawV > 0.72 ? '#f3cf82' : '#6fe3b4');

      setDisp(dragMarkEl, !noDrag);
      if (!noDrag) {
        const dv = clamp(f.dragKg / Math.max(0.1, f.lineKg), 0, 1);
        const dvQ = Math.round(dv * 200) / 200;
        if (dragMarkEl._dv !== dvQ) {
          dragMarkEl._dv = dvQ;
          const [dx, dy] = pt(dvQ, R + 8);
          const rot = (90 - ang(dvQ) * 180 / Math.PI).toFixed(1);
          dragMarkEl.setAttribute('transform', `translate(${dx.toFixed(1)},${dy.toFixed(1)}) rotate(${rot})`);
        }
        setCls(dragMarkEl, f.paying ? 'drag-mark slipping' : 'drag-mark');
      }

      setTxt(dialNumMain, tStr);
      setTxt(dialNumSub, `/ ${lStr} kg`);
      if (!noDrag) {
        const dPctDial = Math.round(clamp((f.dragKg || 0) / Math.max(0.1, f.lineKg), 0.15, 0.90) * 100);
        setTxt(dragPctEl, Z ? `泄力 ${dPctDial}%` : `Drag ${dPctDial}%`);
      }

      const remFrac = clamp(remLineM / Math.max(1, f.maxDist), 0, 1);
      setTxt(spoolLblEl, noDrag ? (Z ? `余 ${remLineM.toFixed(1)}m` : `${remLineM.toFixed(1)}m`) : (Z ? `余线 ${Math.round(remLineM)}m` : `${Math.round(remLineM)}m`));
      setCls(spoolBarEl, remFrac < 0.25 ? 'fh-spool-bar low' : 'fh-spool-bar');
      setWidthPct(spoolFillEl, remFrac * 100);

      // Col 2 Top: Counter-Pull Rod Steering Horizon
      const sideGain = modeId === 'sea' ? 1.2 : modeId === 'fly' ? 1.3 : 1.4;
      const rawLat = (modeId === 'sea' && m.dive) ? (m.dive.side * 0.85) : (f.lateral || 0);
      const fishX = clamp(rawLat / 1.2, -1, 1);
      const rodX = clamp(((game.input && game.input.nx) || 0) * sideGain, -1, 1);
      const fishRight = (rawLat || 1e-3) >= 0;
      const good = (modeId === 'sea' && m.dive) ? (-rodX * m.dive.side > 0.3) : ((f.sidePress || 0) > 0.2);

      setTxt(steerTitle, scheme === 'mouse'
        ? (Z ? '移鼠标反拉控头' : 'Mouse Counter-Steer')
        : scheme === 'touch'
          ? (Z ? '左摇杆反拉控头' : 'Left Stick Counter-Steer')
          : scheme === 'keyboard'
            ? (Z ? 'A / D 侧向反拉' : 'A / D Counter-Steer')
            : (Z ? '鼠标 / A·D 侧向反拉' : 'Mouse / A·D Counter-Steer'));
      setCls(steerCompass, good ? 'steer-compass good' : 'steer-compass');
      setCls(targetZone, fishRight ? 'target-zone left-side' : 'target-zone right-side');
      setTxt(targetLbl, good ? (Z ? '✓ 反拉命中' : '✓ Locked') : (Z ? '反拉靶区' : 'Target'));
      setTxt(fishCur, fishRight ? '🐟▸' : '◂🐟');
      setLeftPct(fishCur, 50 + fishX * 41);
      setLeftPct(rodCur, 50 + rodX * 42);

      const cueTxt = good
        ? (Z ? '✓ 加速耗体' : '✓ Fast Drain')
        : Math.abs(fishX) > 0.14
          ? (fishRight ? (Z ? '← 往左带竿' : '← Pull Left') : (Z ? '往右带竿 →' : 'Pull Right →'))
          : (Z ? '移入绿区反拉' : 'Steer to green');
      setTxt(steerCue, cueTxt);

      // Col 2 Bottom: Mode Tactical Sub-Instrument
      modTai.classList.toggle('hidden', modeId !== 'tai');
      modLure.classList.toggle('hidden', modeId !== 'lure');
      modSea.classList.toggle('hidden', modeId !== 'sea');
      modFly.classList.toggle('hidden', modeId !== 'fly');
      modIce.classList.toggle('hidden', modeId !== 'ice');

      const g = clamp(game.reelGear || 3, 1, 5);
      if (modeId === 'tai') {
        const reachFrac = clamp(f.dist / Math.max(1, f.maxDist), 0, 1.08);
        const bowLoad = clamp(Math.max(rawV, (f.rodLoad || 0) * 0.85, reachFrac > 0.86 ? (reachFrac - 0.12) : 0), 0, 1);
        const tugWarn = reachFrac > 0.84 || rawV > 0.82 || (f.rodLoad || 0) > 0.88;
        setTxt(taiBowLbl, Z ? '手竿满弓蓄能' : 'Pole Bow Flex');
        setCls(taiBowVal, tugWarn ? 'v danger' : bowLoad > 0.35 ? 'v jade' : 'v');
        setTxt(taiBowVal, tugWarn ? (Z ? '⚠ 拔河警戒' : '⚠ Red Zone') : `${Math.round(bowLoad * 100)}%`);
        setWidthPct(taiBowFill, bowLoad * 100);
      } else if (modeId === 'lure') {
        setTxt(lureGearLbl, Z ? `收线速比 G${g}/5` : `Gear G${g}/5`);
        if (g !== lastGear) {
          lastGear = g;
          for (let i = 0; i < 5; i++) gearBars[i].classList.toggle('on', i < g);
        }
        setTxt(lureStateLbl, Z ? '洗鳃/动态' : 'Fish State');
        if (f.behaviour === 'jump') {
          setCls(lureStateVal, 'v danger');
          setTxt(lureStateVal, Z ? '💦 跃水压竿护线' : '💦 Jump · Drop Tip');
        } else if (f.behaviour === 'headshake') {
          setCls(lureStateVal, 'v warn');
          setTxt(lureStateVal, Z ? '〰 水下顿头洗鳃' : '〰 Headshake');
        } else {
          setCls(lureStateVal, 'v jade');
          setTxt(lureStateVal, Z ? '✓ 稳收控张力' : '✓ Steady Retrieve');
        }
      } else if (modeId === 'sea') {
        const bottomM = Math.max(12, Math.round(m.bottomM || 78));
        const curDepth = clamp(Number.isFinite(m.depthM) ? m.depthM : (f.fishDepth != null ? f.fishDepth : f.dist * 0.65), 0.3, bottomM);
        const ascentPct = clamp((1 - curDepth / bottomM) * 100, 4, 96);
        setTxt(seaAltLeft, `${bottomM}m`);
        setTxt(seaAltRight, Z ? `深 ${curDepth.toFixed(1)}m ▶ 0m` : `${curDepth.toFixed(1)}m ▶ 0m`);
        setWidthPct(seaAltFill, ascentPct);
        setLeftPct(seaAltFish, ascentPct);

        const liftingStep = !!(f.pumpLift || (f.dualCoop && !f.windWindow));
        const windStep = !!(f.windWindow || f.pumpTopped || (f.dualCoop && !f.pumpLift));
        setCls(seaBeat1, liftingStep ? 'sea-beat on-lift' : 'sea-beat');
        setTxt(seaBeat1, Z ? '① 右键拔起' : '① RMB Lift');
        setCls(seaBeat2, windStep ? 'sea-beat on-wind' : 'sea-beat');
        setTxt(seaBeat2, Z ? '② 左键2×快收' : '② LMB 2× Wind');
      } else if (modeId === 'fly') {
        const sweetIn = rawV >= 0.15 && rawV <= 0.68;
        const tippetHot = rawV > 0.68;
        setTxt(flySweetLbl, Z ? '细子线护线甜区' : 'Tippet Sweet-Spot');
        setCls(flySweetVal, tippetHot ? 'v danger' : sweetIn ? 'v jade' : 'v warn');
        setTxt(flySweetVal, tippetHot ? (Z ? '⚠ 过载滑线' : '⚠ Overload') : sweetIn ? (Z ? '✓ 甜区缓冲' : '✓ Sweet Zone') : (Z ? '轻收绷紧' : 'Strip Taut'));
        setCls(flySweetPip, tippetHot ? 'fly-sweet-pip hot' : 'fly-sweet-pip');
        setLeftPct(flySweetPip, clamp(dispV, 0.02, 0.98) * 100);
      } else if (modeId === 'ice') {
        const maxHoleD = Math.max(3, Math.round(m.bottom || 10));
        const boreDist = m.fishPos ? Math.max(0, -m.fishPos.y - 0.16) : Math.max(0, f.dist - 0.2);
        const rimRisk = boreDist < 2.6 && (Math.abs(f.lateral || 0) > 0.42 || rawV > 0.80);
        const iceProg = clamp((1 - boreDist / maxHoleD) * 100, 5, 95);
        setTxt(iceDistLbl, Z ? '距冰洞垂直距离' : 'To Ice Bore');
        setCls(iceDistVal, f.canLand || boreDist < 1.5 ? 'v jade' : rimRisk ? 'v danger' : 'v');
        setTxt(iceDistVal, rimRisk ? (Z ? `${boreDist.toFixed(1)}m · 防蹭冰棱` : `${boreDist.toFixed(1)}m · Rim!`) : `${boreDist.toFixed(1)} m`);
        setTxt(iceLeftLbl, `${maxHoleD}m`);
        setTxt(iceRightLbl, Z ? '❄️ 冰洞口' : '❄️ Bore');
        setLeftPct(iceFishCur, iceProg);
      }

      // Col 3: Illuminated 3A Keycap Operation Matrix
      const inp = game.input;
      const ks = inp && inp.keys;
      const reelLit = !!(inp && inp.down) || !!(ks && ks.has('KeyJ'));
      const pumpLit = !noDrag && (!!(inp && inp.right) || !!(ks && ks.has('KeyK')));
      const dragLit = !noDrag && !!(ks && (ks.has('KeyQ') || ks.has('KeyE')));
      const steerLit = !!(ks && (ks.has('KeyA') || ks.has('KeyD') || ks.has('ArrowLeft') || ks.has('ArrowRight'))) || good;
      const spaceLit = !!(ks && ks.has('Space')) || !!game.injectSpace;
      const rows = fightRowCopy(game, noDrag, !!f.canLand, landTool, Z ? 'zh' : 'en');

      setTxt(kReel.capEl, rows[0][0]);
      setTxt(kReel.lblEl, rows[0][1]);
      setCls(kReel.rowEl, reelLit ? 'fh-krow lit' : 'fh-krow');

      setTxt(kPump.capEl, rows[1][0]);
      setTxt(kPump.lblEl, rows[1][1]);
      setCls(kPump.rowEl, noDrag ? 'fh-krow muted' : pumpLit ? 'fh-krow lit' : 'fh-krow');

      setTxt(kDrag.capEl, rows[2][0]);
      setTxt(kDrag.lblEl, rows[2][1]);
      setCls(kDrag.rowEl, noDrag ? 'fh-krow muted' : dragLit ? 'fh-krow lit' : 'fh-krow');

      setTxt(kSteer.capEl, rows[3][0]);
      setTxt(kSteer.lblEl, rows[3][1]);
      setCls(kSteer.rowEl, steerLit ? 'fh-krow lit' : 'fh-krow');

      setTxt(kLand.capEl, rows[4][0]);
      setTxt(kLand.lblEl, rows[4][1]);
      const landReadyCls = scheme === 'touch' && !f.canLand ? 'fh-krow muted' : (spaceLit ? 'fh-krow lit' : f.canLand ? 'fh-krow ready' : 'fh-krow muted');
      setCls(kLand.rowEl, landReadyCls);
    }

    /* ---------- 6. Unified Root State Classes ---------- */
    fishbar.classList.toggle('big', big);
    fishbar.classList.toggle('tiring', tiring);
    fishbar.classList.toggle('land', !!f.canLand);
    fishbar.classList.toggle('harpoon', landTool === 'harpoon');
    fishbar.classList.toggle('gaff', landTool === 'gaff');
    fishbar.classList.toggle('run', running && !tiring && !f.canLand);
    fishbar.classList.toggle('surge', runT > 0 && !isCrit && !isHot);
    fishbar.classList.toggle('hot', isHot && !f.canLand);
    fishbar.classList.toggle('crit', isCrit && !f.canLand);
    fishbar.classList.toggle('snag-warn', covActive);
    fishbar.classList.add('on');

    if (f.canLand && !landed0) { landed0 = true; onBeat && onBeat('land'); }
    if (!f.canLand) landed0 = false;
    if (tiring && !tired0) { tired0 = true; onBeat && onBeat('tiring'); }
  };

  return F;
}
