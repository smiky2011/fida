/* Global light-pastel UI tokens, tactile spring micro-interactions, smooth modal
   entrances, range slider progress fills, thin themed scrollbars, and 6-theme accent
   switching based on slim-web-design. Scoped to UI panels and controls so the 3D
   water canvas and HUD positions stay untouched. */

import { SPECIES, JUNK, SPECIALS, SPOTS, MODES } from './content_slimshi.js';

const ACCENT_KEY = 'fida_slim_accent';
const ACCENT_LOCK_KEY = 'fida_slim_accent_locked';

export const SLIM_ACCENTS = [
  { id: '', key: 'sky', zh: '晴空', en: 'Sky', fill: '#8cbde8', bg: '#f0f6fc', deep: '#164d82' },
  { id: 'lagoon', key: 'lagoon', zh: '青瓷', en: 'Celadon', fill: '#74cbd8', bg: '#edf8f9', deep: '#0f5460' },
  { id: 'periwinkle', key: 'periwinkle', zh: '群青', en: 'Periwinkle', fill: '#96a3eb', bg: '#f1f3fd', deep: '#2c3d96' },
  { id: 'lavender', key: 'lavender', zh: '竹鸢', en: 'Lavender', fill: '#b897ea', bg: '#f5f2fd', deep: '#522d91' },
  { id: 'sakura', key: 'sakura', zh: '荷粉', en: 'Lotus', fill: '#eb9cc0', bg: '#fcf3f7', deep: '#872452' },
  { id: 'peach', key: 'peach', zh: '枫杏', en: 'Apricot', fill: '#f2ad7e', bg: '#fdf5ef', deep: '#7a3a0c' }
];

export const SPOT_ACCENT_MAP = {
  reservoir: 'lagoon',
  ditch: 'lagoon',
  villa: 'sakura',
  stream: 'peach',
  ice: '',
  coast: '',
  harbor: 'periwinkle',
  surge: 'periwinkle',
  neighbor: 'lavender'
};

const VALID_ACCENTS = new Set(SLIM_ACCENTS.map((a) => a.id));
let committedAccent = '';
let accentLocked = false;
let currentSpotId = '';
let themeTimer = 0;

function normalizeAccentId(v) {
  if (v === 'sky') return '';
  return VALID_ACCENTS.has(v) ? v : '';
}

function readSavedAccentState() {
  try {
    const raw = localStorage.getItem(ACCENT_KEY) ?? localStorage.getItem('accent') ?? '';
    const lockRaw = localStorage.getItem(ACCENT_LOCK_KEY);
    return {
      accent: normalizeAccentId(raw),
      locked: lockRaw === '1'
    };
  } catch (_) {
    return { accent: '', locked: false };
  }
}

function applyRootAccent(id, animate = false) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const clean = normalizeAccentId(id);
  const def = SLIM_ACCENTS.find((a) => a.id === clean) || SLIM_ACCENTS[0];
  if (animate) {
    root.classList.add('slim-theming');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('slim-theming'), 360);
  }
  if (clean) root.dataset.accent = clean;
  else delete root.dataset.accent;
  root.dataset.slimAccent = def.key;
  if (currentSpotId) root.dataset.spotTheme = currentSpotId;
}

export function getSlimAccent() {
  return committedAccent;
}

export function isSlimAccentLocked() {
  return accentLocked;
}

export function setSlimAccent(id, { preview = false, manual = true } = {}) {
  const clean = normalizeAccentId(id);
  if (!preview) {
    committedAccent = clean;
    if (manual) {
      accentLocked = true;
      try {
        localStorage.setItem(ACCENT_KEY, clean);
        localStorage.setItem('accent', clean);
        localStorage.setItem(ACCENT_LOCK_KEY, '1');
      } catch (_) { /* ignore storage quota */ }
    }
  }
  applyRootAccent(clean, !preview);
  if (typeof window !== 'undefined' && !preview) {
    window.dispatchEvent(new CustomEvent('slim-accent-change', {
      detail: { accent: clean, key: (SLIM_ACCENTS.find((a) => a.id === clean) || SLIM_ACCENTS[0]).key, locked: accentLocked, spotId: currentSpotId }
    }));
  }
}

export function unlockSlimAccent({ animate = true } = {}) {
  accentLocked = false;
  try {
    localStorage.setItem(ACCENT_LOCK_KEY, '0');
  } catch (_) { /* ignore */ }
  const spotAcc = Object.prototype.hasOwnProperty.call(SPOT_ACCENT_MAP, currentSpotId)
    ? SPOT_ACCENT_MAP[currentSpotId]
    : '';
  committedAccent = normalizeAccentId(spotAcc);
  applyRootAccent(committedAccent, animate);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('slim-accent-change', {
      detail: { accent: committedAccent, key: (SLIM_ACCENTS.find((a) => a.id === committedAccent) || SLIM_ACCENTS[0]).key, locked: false, spotId: currentSpotId }
    }));
  }
}

export function applySpotSlimAccent(spotId, { animate = true } = {}) {
  if (spotId) currentSpotId = String(spotId);
  if (accentLocked) {
    applyRootAccent(committedAccent, false);
    return committedAccent;
  }
  const target = Object.prototype.hasOwnProperty.call(SPOT_ACCENT_MAP, currentSpotId)
    ? SPOT_ACCENT_MAP[currentSpotId]
    : '';
  committedAccent = normalizeAccentId(target);
  applyRootAccent(committedAccent, animate);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('slim-accent-change', {
      detail: { accent: committedAccent, key: (SLIM_ACCENTS.find((a) => a.id === committedAccent) || SLIM_ACCENTS[0]).key, locked: false, spotId: currentSpotId }
    }));
  }
  return committedAccent;
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function springPop(el, scaleDown = 0.94, scaleUp = 1.035) {
  if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return;
  try {
    el.animate([
      { transform: `scale(${scaleDown})` },
      { transform: `scale(${scaleUp})`, offset: 0.55 },
      { transform: 'scale(1)' }
    ], {
      duration: 320,
      easing: 'cubic-bezier(.34, 1.56, .64, 1)'
    });
  } catch (_) { /* ignore animation errors */ }
}

export function syncRangeFill(input) {
  if (!input || input.type !== 'range') return;
  const min = parseFloat(input.min || '0');
  const max = parseFloat(input.max || '100');
  const val = parseFloat(input.value || '0');
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 50;
  input.style.setProperty('--sl-range-p', `${pct.toFixed(1)}%`);
}

export function renderSlimAccentPicker(h, zhFn = () => true) {
  const wrap = h('div', {
    class: 'sl-accent-picker tiny-ok',
    role: 'group',
    'aria-label': zhFn() ? '界面配色' : 'UI theme',
    onmouseleave: () => applyRootAccent(committedAccent, false)
  });

  const labelEl = h('span', { class: 'sl-accent-lbl' });
  const autoBtn = h('button', {
    type: 'button',
    class: 'sl-accent-auto',
    title: zhFn() ? '随当前钓场水色自动调和' : 'Harmonize theme with current fishing spot',
    onclick: (e) => {
      e.stopPropagation();
      unlockSlimAccent({ animate: true });
      springPop(autoBtn, 0.92, 1.08);
      updateDots();
    }
  }, zhFn() ? '随景' : 'Auto');

  const updateDots = () => {
    const cur = committedAccent;
    const curDef = SLIM_ACCENTS.find((a) => a.id === cur) || SLIM_ACCENTS[0];
    labelEl.textContent = zhFn()
      ? (accentLocked ? curDef.zh : `随景·${curDef.zh}`)
      : (accentLocked ? curDef.en : `Auto·${curDef.en}`);
    autoBtn.textContent = zhFn() ? '随景' : 'Auto';
    autoBtn.classList.toggle('on', !accentLocked);
    autoBtn.setAttribute('aria-pressed', !accentLocked ? 'true' : 'false');
    for (const btn of wrap.querySelectorAll('.sl-accent-dot')) {
      const on = accentLocked && (btn.dataset.acc || '') === cur;
      const activeTheme = (btn.dataset.acc || '') === cur;
      btn.classList.toggle('on', activeTheme);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };

  wrap.append(labelEl, autoBtn);
  for (const acc of SLIM_ACCENTS) {
    const title = zhFn() ? `锁定配色：${acc.zh}` : `Lock theme: ${acc.en}`;
    const dot = h('button', {
      type: 'button',
      class: `sl-accent-dot ${acc.id === committedAccent ? 'on' : ''}`,
      'data-acc': acc.id,
      title,
      'aria-label': title,
      'aria-pressed': (accentLocked && acc.id === committedAccent) ? 'true' : 'false',
      style: {
        '--dot-fill': acc.fill,
        '--dot-bg': acc.bg,
        '--dot-deep': acc.deep
      },
      onmouseenter: () => {
        applyRootAccent(acc.id, false);
        labelEl.textContent = zhFn() ? acc.zh : acc.en;
      },
      onclick: (e) => {
        e.stopPropagation();
        setSlimAccent(acc.id, { preview: false, manual: true });
        springPop(dot, 0.85, 1.24);
        updateDots();
      }
    });
    wrap.append(dot);
  }
  if (typeof window !== 'undefined') {
    const sync = () => {
      if (!wrap.isConnected) return;
      updateDots();
    };
    window.addEventListener('slim-accent-change', sync);
  }
  updateDots();
  return wrap;
}

function injectSlimStyles() {
  if (typeof document === 'undefined' || document.getElementById('fida-slimui-styles')) return;
  const st = document.createElement('style');
  st.id = 'fida-slimui-styles';
  st.textContent = `
    :root {
      --sl-bg: #f0f6fc;
      --sl-paper: #ffffff;
      --sl-paper-2: #f5f9fd;
      --sl-wash: #e5effa;
      --sl-line: #d4e2ef;
      --sl-line-2: #e6eef7;
      --sl-ink: #13283b;
      --sl-ink-2: #244562;
      --sl-ink-3: #385b7a;
      --sl-focus: #2b6dad;
      --sl-accent: #164d82;
      --sl-accent-soft: #e3f0fb;
      --sl-accent-pastel: #b7d9f4;
      --sl-accent-fill: #8cbde8;
      --sl-glow: rgba(64, 156, 245, .36);
      --hl-rgb: 64, 156, 245;
      --hl-sel: rgba(64, 156, 245, .11);
      --hl-focus: rgba(64, 156, 245, .17);

      --hud-accent: var(--sl-accent);
      --hud-accent-soft: var(--sl-accent-soft);
      --hud-accent-pastel: var(--sl-accent-pastel);
      --hud-accent-fill: var(--sl-accent-fill);

      --mint: #a9dccb;
      --mint-soft: #e2f4ed;
      --mint-deep: #135847;
      --iris: #c9c0ef;
      --iris-soft: #eeebfb;
      --iris-deep: #463294;
      --apricot: #f6cfa8;
      --apricot-soft: #fdf0e2;
      --apricot-deep: #783a0b;
      --sky-soft: #e3f0f9;
      --sky-deep: #164d82;
      --blossom: #f4b8c8;
      --blossom-soft: #fcebec;
      --blossom-deep: #872452;

      --ok: #195e3a;
      --ok-soft: #e1f3e7;
      --warn: #784808;
      --warn-soft: #fbf0d6;
      --bad: #962338;
      --bad-soft: #fbe5e8;

      --sl-shadow-1: 0 1px 0 rgba(20, 42, 64, .03), 0 8px 22px -10px rgba(20, 42, 64, .14);
      --sl-shadow-2: 0 18px 46px -18px rgba(20, 42, 64, .24);
      --sl-modal-shadow: 0 2px 0 rgba(255, 255, 255, .94) inset, 0 28px 68px -20px rgba(16, 36, 56, .30);

      --r-xs: 5px;
      --r-s: 8px;
      --r-m: 11px;
      --r-l: 18px;
      --r-xl: 26px;
      --r-pill: 999px;

      --formal: 'Noto Serif SC', 'Songti SC', 'STSong', 'PMingLiU', serif;
      --brush: 'Noto Serif SC', 'Songti SC', 'STSong', 'PMingLiU', serif;
      --serif: 'Noto Serif SC', 'Songti SC', 'STSong', 'PMingLiU', serif;
      --sans: 'Inter', 'Noto Serif SC', 'Songti SC', 'STSong', 'PMingLiU', serif;
      --mono: 'Inter', 'Noto Serif SC', 'Songti SC', 'STSong', 'PMingLiU', serif;
      --sl-formal-font: var(--formal);
      --sl-title-font: var(--brush);
      --sl-body-font: var(--serif);
      --sl-ui-font: var(--serif);
      --sl-num-font: 'Inter', var(--serif);
      --sl-ease: cubic-bezier(.22, .8, .24, 1);
      --sl-spring: cubic-bezier(.34, 1.56, .64, 1);
      --sl-enter: cubic-bezier(.22, 1, .36, 1);
      --sl-fs-section: 17px;
      --sl-fw-section: 650;
      --sl-fs-title: 14.5px;
      --sl-fw-title: 650;
      --sl-fs-body: 13px;
      --sl-fw-body: 500;
      --sl-fs-meta: 12px;
      --sl-fw-meta: 550;
    }

    :root[data-accent="lagoon"], [data-accent="lagoon"] {
      --sl-bg: #eef8f9;
      --sl-paper-2: #f4fbfb;
      --sl-wash: #dff2f4;
      --sl-line: #cfe6ea;
      --sl-line-2: color-mix(in srgb, #cfe6ea 55%, #ffffff);
      --sl-accent: #0f5460;
      --sl-accent-soft: #def3f5;
      --sl-accent-pastel: #ade3ea;
      --sl-accent-fill: #74cbd8;
      --sl-focus: #1f7b8b;
      --hl-rgb: 40, 175, 195;
      --hl-sel: rgba(40, 175, 195, .11);
      --hl-focus: rgba(40, 175, 195, .17);
      --sl-glow: rgba(40, 175, 195, .36);
    }

    :root[data-accent="periwinkle"], [data-accent="periwinkle"] {
      --sl-bg: #f1f3fd;
      --sl-paper-2: #f6f8fe;
      --sl-wash: #e6eafb;
      --sl-line: #d6dbf3;
      --sl-line-2: color-mix(in srgb, #d6dbf3 55%, #ffffff);
      --sl-accent: #2c3d96;
      --sl-accent-soft: #e5e8fb;
      --sl-accent-pastel: #c1c8f4;
      --sl-accent-fill: #96a3eb;
      --sl-focus: #4757bf;
      --hl-rgb: 95, 110, 235;
      --hl-sel: rgba(95, 110, 235, .11);
      --hl-focus: rgba(95, 110, 235, .17);
      --sl-glow: rgba(95, 110, 235, .36);
    }

    :root[data-accent="lavender"], [data-accent="lavender"] {
      --sl-bg: #f6f2fd;
      --sl-paper-2: #faf7fe;
      --sl-wash: #efe7fb;
      --sl-line: #e1d6f3;
      --sl-line-2: color-mix(in srgb, #e1d6f3 55%, #ffffff);
      --sl-accent: #522d91;
      --sl-accent-soft: #f0e8fb;
      --sl-accent-pastel: #d8c4f4;
      --sl-accent-fill: #b897ea;
      --sl-focus: #7449bd;
      --hl-rgb: 150, 105, 235;
      --hl-sel: rgba(150, 105, 235, .11);
      --hl-focus: rgba(150, 105, 235, .17);
      --sl-glow: rgba(150, 105, 235, .36);
    }

    :root[data-accent="sakura"], [data-accent="sakura"] {
      --sl-bg: #fcf3f7;
      --sl-paper-2: #fdf8fa;
      --sl-wash: #f9e8f0;
      --sl-line: #efd8e3;
      --sl-line-2: color-mix(in srgb, #efd8e3 55%, #ffffff);
      --sl-accent: #872452;
      --sl-accent-soft: #fbe7f0;
      --sl-accent-pastel: #f3c2d8;
      --sl-accent-fill: #eb9cc0;
      --sl-focus: #b34278;
      --hl-rgb: 236, 110, 160;
      --hl-sel: rgba(236, 110, 160, .11);
      --hl-focus: rgba(236, 110, 160, .17);
      --sl-glow: rgba(236, 110, 160, .36);
    }

    :root[data-accent="peach"], [data-accent="peach"] {
      --sl-bg: #fdf5ef;
      --sl-paper-2: #fef9f5;
      --sl-wash: #fbebdf;
      --sl-line: #f1dccd;
      --sl-line-2: color-mix(in srgb, #f1dccd 55%, #ffffff);
      --sl-accent: #7a3a0c;
      --sl-accent-soft: #fdeadb;
      --sl-accent-pastel: #f8cfae;
      --sl-accent-fill: #f2ad7e;
      --sl-focus: #b35c1e;
      --hl-rgb: 245, 150, 90;
      --hl-sel: rgba(245, 150, 90, .11);
      --hl-focus: rgba(245, 150, 90, .17);
      --sl-glow: rgba(245, 150, 90, .36);
    }

    html, body {
      font-synthesis: style;
      font-synthesis-weight: none;
    }

    html.slim-theming .modal > .paper,
    html.slim-theming .aq-panel,
    html.slim-theming #map .side,
    html.slim-theming #map .sheet,
    html.slim-theming #card,
    html.slim-theming #where,
    html.slim-theming #cond,
    html.slim-theming #ledger,
    html.slim-theming .sl-accent-picker {
      transition: background-color .3s ease, color .3s ease, box-shadow .3s ease;
    }

    /* Thin, rounded, theme-tinted scrollbars inside modals & scrollable panels */
    .modal *, .aq-panel *, .slip *, #map .side *, #title *, #card * {
      scrollbar-width: thin;
      scrollbar-color: color-mix(in srgb, var(--sl-accent-fill) 58%, transparent) transparent;
    }
    .modal *::-webkit-scrollbar,
    .modal > .paper::-webkit-scrollbar,
    .aq-panel *::-webkit-scrollbar,
    .slip::-webkit-scrollbar,
    #map .side .scroll::-webkit-scrollbar {
      width: 9px;
      height: 9px;
    }
    .aq-panel .aq-list::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    .modal *::-webkit-scrollbar-track,
    .modal > .paper::-webkit-scrollbar-track,
    .aq-panel *::-webkit-scrollbar-track,
    .slip::-webkit-scrollbar-track {
      background: transparent;
    }
    .modal *::-webkit-scrollbar-thumb,
    .modal > .paper::-webkit-scrollbar-thumb,
    .aq-panel *::-webkit-scrollbar-thumb,
    .slip::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--sl-accent-fill) 52%, transparent);
      border-radius: 999px;
      border: 2.5px solid transparent;
      background-clip: padding-box;
    }
    .modal *::-webkit-scrollbar-thumb:hover,
    .modal > .paper::-webkit-scrollbar-thumb:hover,
    .aq-panel *::-webkit-scrollbar-thumb:hover {
      background-color: color-mix(in srgb, var(--sl-accent-fill) 82%, transparent);
    }

    /* Smooth modal backdrop & springy paper entrance */
    @keyframes slBackdropFade {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes slModalSpringIn {
      from { opacity: 0; transform: translateY(12px) scale(.965); }
      to { opacity: 1; transform: none; }
    }

    #ui .modal {
      z-index: 180;
      animation: slBackdropFade .24s var(--sl-enter) both;
    }

    #ui .modal > .paper,
    .sl-modal {
      --ink: var(--sl-ink);
      --ink-2: var(--sl-ink-2);
      --ink-3: var(--sl-ink-3);
      min-height: 0;
      min-width: 0;
      max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 16px);
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      overscroll-behavior: contain;
      padding-bottom: max(18px, calc(12px + env(safe-area-inset-bottom, 0px)));
      background: linear-gradient(180deg, #ffffff 0%, var(--sl-bg) 100%);
      color: var(--sl-ink);
      font-family: var(--sl-ui-font);
      border-radius: var(--r-xl);
      box-shadow: var(--sl-modal-shadow);
      animation: slModalSpringIn .34s var(--sl-enter) both;
      font-variant-numeric: tabular-nums lining-nums;
    }

    .sl-modal-body {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      overscroll-behavior: contain;
      padding-bottom: max(16px, env(safe-area-inset-bottom, 0px));
    }

    #ui .modal > .paper::after {
      display: none;
    }

    #ui .modal > .paper h2 {
      font-family: var(--sl-title-font);
      color: var(--sl-ink);
      font-size: 26px;
      font-weight: 700;
      line-height: 1.3;
      letter-spacing: .04em;
    }

    #ui .modal > .paper .note,
    #ui .modal > .paper .subnote {
      color: var(--sl-ink-2);
      font-family: var(--sl-ui-font);
      font-size: var(--sl-fs-body);
      font-weight: var(--sl-fw-body);
      line-height: 1.55;
    }

    #ui .modal .x {
      background: var(--sl-wash);
      color: var(--sl-ink-2);
      width: 40px;
      height: 40px;
      border-radius: 999px;
      display: inline-grid;
      place-items: center;
      font-family: var(--sl-ui-font);
      font-size: 22px;
      transition: transform .24s var(--sl-spring), background-color .18s var(--sl-ease), color .18s var(--sl-ease), box-shadow .2s var(--sl-ease);
    }
    #ui .modal .x:hover {
      background: var(--sl-accent-soft);
      color: var(--sl-accent);
      transform: translateY(-1.5px) scale(1.06);
      box-shadow: 0 6px 16px -6px var(--sl-glow);
    }
    #ui .modal .x:active {
      transform: scale(.92);
    }

    /* Tactile jelly spring buttons across UI surfaces */
    .btn, .top-pill, .seg button, .dock .act {
      transition:
        transform .26s var(--sl-spring),
        background-color .18s var(--sl-ease),
        box-shadow .2s var(--sl-ease),
        color .18s var(--sl-ease);
    }
    .btn:hover:not([disabled]),
    .top-pill:hover:not([disabled]) {
      transform: translateY(-1.5px);
    }
    .btn:active:not([disabled]),
    .top-pill:active:not([disabled]),
    .seg button:active:not([disabled]) {
      transform: scale(.95) !important;
      transition-duration: .08s;
    }

    /* Borderless soft-pastel buttons inside modals & aquarium slip */
    #ui .modal .btn,
    #ui .aq-panel .btn {
      border: 0;
      border-radius: 11px;
      font-family: var(--sl-ui-font);
      font-weight: 600;
      font-size: var(--sl-fs-body);
      letter-spacing: 0;
      padding: 8px 15px;
      background: var(--sl-wash);
      color: var(--sl-ink);
      box-shadow: 0 1px 0 rgba(255, 255, 255, .85) inset;
      font-variant-numeric: tabular-nums;
    }
    #ui .modal .btn:hover:not([disabled]),
    #ui .aq-panel .btn:hover:not([disabled]) {
      background: var(--sl-accent-soft);
      color: var(--sl-accent);
      box-shadow: 0 6px 16px -6px var(--sl-glow);
    }
    #ui .modal .btn.jade,
    #ui .aq-panel .btn.jade {
      background: var(--mint-soft);
      color: var(--mint-deep);
      box-shadow: none;
    }
    #ui .modal .btn.jade:hover:not([disabled]),
    #ui .aq-panel .btn.jade:hover:not([disabled]) {
      background: var(--mint);
      color: #0e4a3b;
      box-shadow: 0 7px 18px -7px rgba(36, 128, 106, .34);
    }
    #ui .modal .btn.seal,
    #ui .aq-panel .btn.seal {
      background: var(--sl-accent-soft);
      color: var(--sl-accent);
      box-shadow: none;
    }
    #ui .modal .btn.seal:hover:not([disabled]),
    #ui .aq-panel .btn.seal:hover:not([disabled]) {
      background: var(--sl-accent-pastel);
      color: var(--sl-ink);
      box-shadow: 0 7px 18px -7px var(--sl-glow);
    }
    #ui .modal .btn[disabled],
    #ui .aq-panel .btn[disabled] {
      background: var(--sl-paper-2);
      color: var(--sl-ink-3);
      box-shadow: none;
      filter: none;
    }
    #ui .modal .btn.sm,
    #ui .aq-panel .btn.sm {
      padding: 6px 12px;
      font-size: var(--sl-fs-meta);
      font-weight: var(--sl-fw-meta);
      border-radius: 9px;
      min-height: 30px;
    }

    /* Segmented capsule tracks with crisp white thumb feel */
    #ui .modal .seg,
    #ui .aq-panel .seg,
    #map .modes,
    .sl-tabs,
    .sl-seg {
      position: relative;
      display: inline-flex;
      flex-wrap: wrap;
      max-width: 100%;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--sl-wash);
      border: 0;
    }
    #ui .modal .seg button,
    #ui .aq-panel .seg button,
    #map .modes button,
    .sl-tabs button,
    .sl-seg button {
      position: relative;
      z-index: 1;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--sl-ink-2);
      font-family: var(--sl-ui-font);
      font-size: var(--sl-fs-meta);
      font-weight: var(--sl-fw-meta);
      font-variant-numeric: tabular-nums;
      padding: 6px 14px;
      min-height: 34px;
      white-space: nowrap;
    }
    #ui .modal .seg button:hover:not(.on):not([disabled]),
    #ui .aq-panel .seg button:hover:not(.on):not([disabled]),
    #map .modes button:hover:not(.on):not([disabled]),
    .sl-tabs button:hover:not(.on):not([disabled]),
    .sl-seg button:hover:not(.on):not([disabled]) {
      color: var(--sl-ink);
      background: rgba(255, 255, 255, .6);
      transform: translateY(-1px);
    }
    #ui .modal .seg button.on,
    #ui .aq-panel .seg button.on,
    #map .modes button.on,
    .sl-tabs button.on,
    .sl-seg button.on {
      background: #ffffff;
      color: var(--sl-accent);
      font-weight: 600;
      box-shadow: 0 2px 8px -2px rgba(20, 42, 64, .18);
    }
    @media (max-width: 680px), (max-height: 500px) {
      .sl-tabs,
      .sl-seg,
      #map .modes,
      #photo .seg {
        display: flex;
        flex-wrap: nowrap;
        width: fit-content;
        max-width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x;
        scrollbar-width: none;
        gap: 6px;
        padding-bottom: 4px;
        flex-shrink: 0;
      }
      .sl-tabs::-webkit-scrollbar,
      .sl-seg::-webkit-scrollbar,
      #map .modes::-webkit-scrollbar,
      #photo .seg::-webkit-scrollbar {
        display: none;
      }
      .sl-tabs > *,
      .sl-seg > *,
      #map .modes button,
      #photo .seg button {
        flex: 0 0 auto;
        white-space: nowrap;
      }
    }

    /* Soft cards & tables inside modals (no harsh dark borders) */
    #ui .modal .cell,
    #ui .modal .tk-card,
    #ui .modal .rv-item,
    #ui .aq-panel .aq-row,
    #ui .aq-panel .cell {
      border: 0;
      border-radius: var(--r-l);
      background: #ffffff;
      box-shadow: var(--sl-shadow-1);
      font-family: var(--sl-ui-font);
      transition: transform .26s var(--sl-spring), box-shadow .26s var(--sl-ease), background-color .2s var(--sl-ease);
    }
    #ui .modal .cell:hover,
    #ui .modal .tk-card:hover,
    #ui .aq-panel .aq-row:hover {
      transform: translateY(-2.5px);
      box-shadow: var(--sl-shadow-2);
    }
    #ui .modal .cell.on,
    #ui .modal .tk-card.done,
    #ui .aq-panel .aq-row.focused {
      background: color-mix(in srgb, var(--mint-soft) 72%, #ffffff);
      box-shadow: 0 8px 22px -12px rgba(36, 128, 106, .28);
    }
    #ui .modal .cell.unknown {
      background: var(--sl-paper-2);
      color: var(--sl-ink-2);
    }
    #ui .modal .tr-card {
      border: 0;
      border-radius: var(--r-l);
      box-shadow: var(--sl-shadow-1);
      transition: transform .28s var(--sl-spring), box-shadow .28s var(--sl-ease);
    }
    #ui .modal .tr-card:hover {
      transform: translateY(-3px);
      box-shadow: var(--sl-shadow-2);
    }
    #ui .modal table {
      border-collapse: separate;
      border-spacing: 0;
      width: 100%;
    }
    #ui .modal th {
      background: var(--sl-wash);
      color: var(--sl-ink-2);
      border: 0;
      font-size: var(--sl-fs-meta);
      font-weight: 600;
      padding: 8px 12px;
    }
    #ui .modal td {
      border: 0;
      font-size: var(--sl-fs-body);
      padding: 8px 12px;
    }
    #ui .modal tbody tr:nth-child(even) td {
      background: var(--sl-paper-2);
    }

    /* Range sliders: pastel progress track + round white porcelain 3D knob */
    input[type="range"] {
      -webkit-appearance: none;
      appearance: none;
      height: 24px;
      background: transparent;
      cursor: pointer;
    }
    input[type="range"]:focus-visible {
      outline: none;
    }
    input[type="range"]::-webkit-slider-runnable-track {
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(
        90deg,
        var(--sl-accent-fill) 0%,
        var(--sl-accent-fill) var(--sl-range-p, 50%),
        var(--sl-accent-pastel) var(--sl-range-p, 50%),
        var(--sl-accent-pastel) 100%
      );
    }
    input[type="range"]::-moz-range-track {
      height: 6px;
      border-radius: 999px;
      background: var(--sl-accent-pastel);
    }
    input[type="range"]::-moz-range-progress {
      height: 6px;
      border-radius: 999px;
      background: var(--sl-accent-fill);
    }
    input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 18px;
      height: 18px;
      margin-top: -6px;
      border-radius: 50%;
      border: 2px solid var(--sl-accent-fill);
      background: radial-gradient(circle at 35% 30%, #ffffff 0%, #f1f7fd 75%, #e3effb 100%);
      box-shadow: 0 2px 6px rgba(29, 58, 80, .24), 0 0 0 3px rgba(var(--hl-rgb), .08);
      transition: transform .22s var(--sl-spring), box-shadow .2s var(--sl-ease);
    }
    input[type="range"]::-moz-range-thumb {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid var(--sl-accent-fill);
      background: radial-gradient(circle at 35% 30%, #ffffff 0%, #f1f7fd 80%);
      box-shadow: 0 2px 6px rgba(29, 58, 80, .24);
      transition: transform .22s var(--sl-spring), box-shadow .2s var(--sl-ease);
    }
    input[type="range"]:hover::-webkit-slider-thumb,
    input[type="range"]:active::-webkit-slider-thumb {
      transform: scale(1.16);
      box-shadow: 0 3px 10px rgba(29, 58, 80, .28), 0 0 0 5px rgba(var(--hl-rgb), .18);
    }
    input[type="range"]:hover::-moz-range-thumb,
    input[type="range"]:active::-moz-range-thumb {
      transform: scale(1.16);
    }

    /* Spot-adaptive + 6-dot pastel accent picker */
    .sl-accent-picker {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--sl-wash);
    }
    .sl-accent-lbl {
      font-family: var(--sl-ui-font);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--sl-accent);
      min-width: 3em;
      text-align: right;
      margin-right: 2px;
      user-select: none;
    }
    .sl-accent-auto {
      border: 0;
      border-radius: 999px;
      padding: 3px 9px;
      font-family: var(--sl-ui-font);
      font-size: 11.5px;
      font-weight: 600;
      background: rgba(255, 255, 255, .58);
      color: var(--sl-ink-2);
      cursor: pointer;
      transition: transform .22s var(--sl-spring), background-color .18s ease, color .18s ease, box-shadow .18s ease;
    }
    .sl-accent-auto.on {
      background: #ffffff;
      color: var(--sl-accent);
      box-shadow: 0 2px 6px -2px rgba(20, 42, 64, .18);
    }
    .sl-accent-dot {
      position: relative;
      width: 18px;
      height: 18px;
      padding: 0;
      border: 1px solid color-mix(in srgb, var(--dot-fill) 34%, transparent);
      border-radius: 50%;
      background: var(--dot-bg, #f0f6fc);
      display: inline-grid;
      place-items: center;
      box-sizing: border-box;
      cursor: pointer;
      transition: transform .24s var(--sl-spring), box-shadow .2s var(--sl-ease), border-color .2s var(--sl-ease);
    }
    .sl-accent-dot::before {
      content: '';
      position: absolute;
      width: 11.5px;
      height: 11.5px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--dot-fill) 44%, #ffffff);
      pointer-events: none;
    }
    .sl-accent-dot::after {
      content: '';
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, var(--dot-fill), color-mix(in srgb, var(--dot-deep, #164d82) 68%, var(--dot-fill)));
      pointer-events: none;
    }
    .sl-accent-dot:hover {
      transform: translateY(-1.5px) scale(1.15);
    }
    .sl-accent-dot.on {
      transform: translateY(-1.5px) scale(1.18);
      border-color: var(--dot-fill);
      box-shadow: 0 4px 10px -2px color-mix(in srgb, var(--dot-fill) 58%, transparent), 0 0 0 2px #ffffff, 0 0 0 3.5px color-mix(in srgb, var(--dot-fill) 72%, transparent);
    }

    /* 3-Ring Concentric Pastel-Jade Indicator Dots (同心圆，超浅色背景，浅色圆向里) */
    .sl-jade-dot,
    .sl-concentric-dot {
      --cj-outer: #ECF9F3;
      --cj-border: rgba(46, 168, 122, 0.16);
      --cj-mid: #BFEBD8;
      --cj-core-hi: #52D6A4;
      --cj-core-lo: #21966D;
      position: relative;
      display: inline-grid;
      place-items: center;
      width: 17px;
      height: 17px;
      border-radius: 50%;
      background: var(--cj-outer);
      border: 1px solid var(--cj-border);
      box-sizing: border-box;
      flex: 0 0 auto;
      vertical-align: middle;
      font-style: normal;
      line-height: 0;
    }
    .sl-jade-dot::before,
    .sl-concentric-dot::before {
      content: '';
      position: absolute;
      width: 10.5px;
      height: 10.5px;
      border-radius: 50%;
      background: var(--cj-mid);
      pointer-events: none;
    }
    .sl-jade-dot::after,
    .sl-concentric-dot::after {
      content: '';
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, var(--cj-core-hi), var(--cj-core-lo));
      box-shadow: 0 0.5px 1.5px rgba(21, 118, 84, 0.20);
      pointer-events: none;
    }
    .sl-jade-dot.sm,
    .sl-concentric-dot.sm {
      width: 16px;
      height: 16px;
    }
    .sl-jade-dot.sm::before,
    .sl-concentric-dot.sm::before {
      width: 10px;
      height: 10px;
    }
    .sl-jade-dot.sm::after,
    .sl-concentric-dot.sm::after {
      width: 5.5px;
      height: 5.5px;
    }
    .sl-jade-dot.lg,
    .sl-concentric-dot.lg {
      width: 18px;
      height: 18px;
    }
    .sl-jade-dot.lg::before,
    .sl-concentric-dot.lg::before {
      width: 11px;
      height: 11px;
    }
    .sl-jade-dot.lg::after,
    .sl-concentric-dot.lg::after {
      width: 6px;
      height: 6px;
    }

    /* Mobile-compact HUD anti-overlap refinements (placed after mobile_slimshi styles via #ui specificity) */
    #ui #hud.mobile-compact #rail.mob-collapsed::before {
      padding: 0 10px;
      font-size: 12px;
    }
    #ui #hud.mobile-compact #fishbar {
      padding: 4px 8px 5px !important;
    }
    #ui #hud.mobile-compact #fishbar .fb-head {
      flex-wrap: nowrap !important;
      overflow: hidden;
      gap: 4px !important;
      font-size: 12px !important;
      line-height: 1.15 !important;
    }
    #ui #hud.mobile-compact #fishbar .fb-stages,
    #ui #hud.mobile-compact #fishbar .cover-alert {
      display: none !important;
    }
    #ui #hud.mobile-compact #fishbar .fb-head > *:nth-child(n+3) {
      display: none !important;
    }
    #ui #hud.mobile-compact #fishbar .nm {
      font-size: 14.5px;
      line-height: 1.1;
      white-space: nowrap;
    }
    #ui #hud.mobile-compact #fishbar .bar {
      height: 7px;
      margin-top: 2px;
    }
    #ui #hud.mobile-compact #fishbar .tag {
      margin-top: 2px;
      padding: 1.5px 7px;
      font-size: 10.5px;
      line-height: 1.18;
      flex-wrap: nowrap !important;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    #ui #hud.mobile-compact #fishbar .tag kbd {
      display: none;
    }
    #ui #hud.coarse #tutor .keys {
      display: none;
    }
    @media (max-width: 440px) {
      #ui #hud.narrow #tutor .coach-academy-fig {
        display: none !important;
      }
    }
    #ui #hud.coarse #tutor {
      padding: 8px 12px 8px;
    }
    #ui #hud.coarse #tutor .top {
      margin-bottom: 3px;
    }
    #ui #hud.coarse #tutor .top b {
      font-size: 16.5px;
    }
    #ui #hud.coarse #tutor p {
      margin: 0 0 5px;
      font-size: 12px;
      line-height: 1.35;
    }
    #ui #hud.coarse #tutor .btn.small {
      padding: 4px 10px;
      font-size: 12.5px;
    }

    /* Equipped badge concentric jade indicator in Armory without touching armory_slimshi.js */
    #ui .arm-visual-pill.jade {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding-left: 5px;
    }
    #ui .arm-visual-pill.jade::before {
      content: '';
      width: 16px;
      height: 16px;
      border-radius: 50%;
      flex: 0 0 auto;
      box-sizing: border-box;
      border: 1px solid rgba(46, 168, 122, 0.16);
      background: radial-gradient(
        circle,
        #52D6A4 0px,
        #21966D 2.75px,
        #BFEBD8 3.2px,
        #BFEBD8 5.0px,
        #ECF9F3 5.5px,
        #ECF9F3 100%
      );
    }

    /* Authentic slim-web-design Highlight Smooth-Window Tour Engine */
    .sl-tour-veil {
      position: fixed;
      inset: 0;
      z-index: 950;
      opacity: 0;
      pointer-events: auto;
      transition: opacity .28s var(--sl-ease);
    }
    .sl-tour-veil.in {
      opacity: 1;
    }
    .sl-tour-veil svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .sl-tour-ring {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 951;
      pointer-events: none;
      border: 0;
      opacity: 0;
      transition: opacity .28s var(--sl-ease);
      box-shadow: 0 0 26px 4px color-mix(in srgb, var(--sl-focus, #2b6dad) 40%, transparent);
      will-change: transform, width, height;
    }
    .sl-tour-ring.in {
      opacity: 1;
    }
    .sl-tour-ring.pulse {
      animation: slTourPulse .9s var(--sl-ease) 1;
    }
    @keyframes slTourPulse {
      0% {
        box-shadow:
          0 0 0 0 color-mix(in srgb, var(--sl-focus, #2b6dad) 36%, transparent),
          0 0 26px 4px color-mix(in srgb, var(--sl-focus, #2b6dad) 40%, transparent);
      }
      100% {
        box-shadow:
          0 0 0 16px transparent,
          0 0 26px 4px color-mix(in srgb, var(--sl-focus, #2b6dad) 40%, transparent);
      }
    }
    .sl-tour-card {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 952;
      width: min(320px, calc(100vw - 24px));
      padding: 16px 18px 14px;
      border: 0;
      background: linear-gradient(180deg, #ffffff 0%, var(--sl-paper, #ffffff) 68%, var(--sl-paper-2, #f5f9fd) 100%);
      color: var(--sl-ink, #13283b);
      font-family: var(--sl-ui-font);
      border-radius: var(--r-l, 18px);
      box-shadow: var(--sl-modal-shadow);
      opacity: 0;
      pointer-events: auto;
      transition: opacity .28s var(--sl-ease);
      will-change: transform;
      font-variant-numeric: tabular-nums;
    }
    .sl-tour-card.in {
      opacity: 1;
    }
    .sl-tour-card > * {
      transition: opacity .18s var(--sl-ease), transform .28s var(--sl-ease);
    }
    .sl-tour-card.swap > * {
      opacity: 0;
      transform: translateY(6px);
    }
    .sl-tour-card h4 {
      margin: 0 28px 6px 0;
      font-family: var(--sl-ui-font);
      font-size: 15px;
      font-weight: 700;
      line-height: 1.35;
      color: var(--sl-ink, #13283b);
    }
    .sl-tour-card p {
      margin: 0 0 13px;
      font-size: 13px;
      line-height: 1.62;
      color: var(--sl-ink-2, #244562);
    }
    .sl-tour-x {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--sl-ink-3, #385b7a);
      font-size: 18px;
      line-height: 1;
      display: inline-grid;
      place-items: center;
      cursor: pointer;
      transition: background-color .18s ease, color .18s ease, transform .2s var(--sl-spring);
    }
    .sl-tour-x:hover {
      background: var(--sl-wash, #e5effa);
      color: var(--sl-ink, #13283b);
      transform: scale(1.08);
    }
    .sl-tour-row {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .sl-tour-prog {
      font-size: 12px;
      font-weight: 600;
      color: var(--sl-ink-3, #385b7a);
      font-variant-numeric: tabular-nums;
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    .sl-tour-dots {
      display: inline-flex;
      align-items: center;
      gap: 3.5px;
    }
    .sl-tour-dots i {
      width: 5px;
      height: 5px;
      border-radius: 3px;
      background: var(--sl-line, #d4e2ef);
      transition: background .3s, width .35s var(--sl-spring);
    }
    .sl-tour-dots i.on {
      width: 13px;
      background: var(--sl-accent-fill, #8cbde8);
    }
    .sl-tour-btn {
      min-height: 30px;
      padding: 0 12px;
      border: 0;
      border-radius: 9px;
      font-family: var(--sl-ui-font);
      font-size: 12.5px;
      font-weight: 650;
      cursor: pointer;
      transition: transform .18s var(--sl-spring), background-color .2s ease, color .2s ease;
    }
    .sl-tour-btn:active {
      transform: scale(.94);
    }
    .sl-tour-btn.ghost {
      background: var(--sl-paper-2, #f5f9fd);
      color: var(--sl-ink, #13283b);
    }
    .sl-tour-btn.ghost:hover {
      background: var(--sl-wash, #e5effa);
    }
    .sl-tour-btn.primary {
      background: var(--sl-accent-soft, #e3f0fb);
      color: var(--sl-accent, #164d82);
    }
    .sl-tour-btn.primary:hover {
      background: color-mix(in srgb, var(--sl-accent-fill, #8cbde8) 42%, var(--sl-paper, #ffffff));
    }
    .sl-tour-skip {
      margin-top: 8px;
      border: 0;
      background: none;
      padding: 2px 0;
      color: var(--sl-ink-3, #385b7a);
      font-family: var(--sl-ui-font);
      font-size: 12px;
      cursor: pointer;
      transition: color .18s ease;
    }
    .sl-tour-skip:hover {
      color: var(--sl-accent, #164d82);
    }
    @media (pointer: coarse) {
      .sl-tour-x {
        width: 40px;
        height: 40px;
      }
      .sl-tour-btn {
        min-height: 40px;
        min-width: 44px;
      }
      .sl-tour-skip {
        min-height: 36px;
      }
    }

    /* Reusable clip-path progress meter (slim-web-design §Bars) */
    .sl-meter {
      height: 8px;
      border-radius: 4px;
      background: var(--sl-wash);
      overflow: hidden;
    }
    .sl-meter > i {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: 4px;
      background: var(--sl-accent-fill);
      clip-path: inset(0 calc(100% - var(--p, 0) * 1%) 0 0 round 4px);
      transition: clip-path .48s var(--sl-ease);
    }
    .sl-meter > i.mint { background: var(--mint); }
    .sl-meter > i.apricot { background: var(--apricot); }
    .sl-meter > i.iris { background: var(--iris); }

    @media (pointer: coarse) {
      #ui .modal .x {
        width: 44px;
        height: 44px;
      }
      #ui .modal .btn,
      #ui .modal .btn.sm,
      #ui .aq-panel .btn,
      #ui .aq-panel .btn.sm,
      #ui .modal .seg button,
      #ui .aq-panel .seg button,
      #map .modes button {
        min-height: 40px;
        min-width: 44px;
      }
      input[type="range"] {
        min-height: 40px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: .01ms !important;
        transition-duration: .01ms !important;
      }
    }

    /* Rare ichthyology CJK glyphs share the same unified Noto Serif SC face as every other title. */
    .fida-rare-glyph-serif {
      font-family: var(--serif) !important;
      font-weight: 700 !important;
      letter-spacing: .04em !important;
    }
  `;
  document.head.appendChild(st);
}

let slimObserverInstalled = false;
let coreFontsWarmed = false;
let hoverWheelRouterInstalled = false;

const RARE_BRUSH_MISSING_RE = /[鰤鲯鲹鳡]/u;
export function needsUnifiedSerifTitle(text) {
  return RARE_BRUSH_MISSING_RE.test(String(text || ''));
}

function buildAllGameTitleChars() {
  const chars = new Set('的钓鱼一中新日月有点网宣纸过秤单鱼王臻品奇物勋章深夜渔庄私家鱼塘室内生态巨缸');
  const collect = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const v of Object.values(obj)) {
      if (!v || typeof v !== 'object') continue;
      if (typeof v.zh === 'string') {
        for (const ch of v.zh) {
          if (ch.trim()) chars.add(ch);
        }
      }
    }
  };
  collect(SPECIES);
  collect(JUNK);
  collect(SPECIALS);
  collect(SPOTS);
  collect(MODES);
  return [...chars].join('');
}

export function warmCoreGameFonts() {
  if (coreFontsWarmed || typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return;
  coreFontsWarmed = true;
  // One glyph loads the entire atomic unified WOFF2 (~6k CJK) in a single fetch.
  const specs = [
    ['400 16px "Noto Serif SC"', '一'],
    ['700 24px "Noto Serif SC"', '一'],
    ['600 14px "Inter"', '0123456789.kgcm%']
  ];
  for (const [spec, sample] of specs) {
    try {
      const p = document.fonts.load(spec, sample);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* fail-open: never block boot */ }
  }
}

/* Global Zero-Click Hover-to-Wheel Router:
   Hovering anywhere over an open modal, sidebar, pond panel, armory, dex, bistro, or kitchen picker
   scrolls its scrollable list immediately on mouse wheel / trackpad WITHOUT clicking first! */
const HOVER_WHEEL_HOST_SEL = [
  '.aq-panel', '.so-tankp', '#armory', '#dex', '#izakaya-modal .izk-dialog',
  '#izakaya-modal', '.modal .paper', '#card.on', '#cookui.pick', '#map .side'
].join(', ');

const PRIMARY_SCROLLER_SELS = [
  '.aq-list', '.so-tlist', '.arm-scroll', '.arm-atelier-split', '.arm-mobile-scroll',
  '.dg-gallery', '.dg-curios-pane', '.dg-detail',
  '.izk-body', '.izk-cand-scroll', '.so-body', '#cookui.pick .cards'
];

function isVerticallyScrollable(el) {
  if (!el || el.nodeType !== 1 || el.clientHeight <= 0) return false;
  if (el.scrollHeight <= el.clientHeight + 2) return false;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  return cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cs.overflowY === 'overlay';
}

function canScrollInDir(el, dy) {
  if (!isVerticallyScrollable(el)) return false;
  if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  if (dy < 0) return el.scrollTop > 0;
  return false;
}

function wheelDeltaYPx(e, refEl) {
  let dy = e.deltaY || 0;
  if (e.deltaMode === 1) dy *= 32;
  else if (e.deltaMode === 2) dy *= Math.max(240, (refEl && refEl.clientHeight ? refEl.clientHeight * 0.85 : 360));
  return dy;
}

function findPrimaryScrollerInHost(host, dy) {
  if (!host) return null;
  for (const sel of PRIMARY_SCROLLER_SELS) {
    for (const el of host.querySelectorAll(sel)) {
      if (canScrollInDir(el, dy)) return el;
    }
  }
  for (const sel of PRIMARY_SCROLLER_SELS) {
    for (const el of host.querySelectorAll(sel)) {
      if (isVerticallyScrollable(el)) return el;
    }
  }
  if (isVerticallyScrollable(host)) return host;
  const candidates = [];
  for (const el of host.querySelectorAll('*')) {
    if (isVerticallyScrollable(el)) candidates.push(el);
  }
  if (!candidates.length) return null;
  const dirMatch = candidates.filter((el) => canScrollInDir(el, dy));
  const pool = dirMatch.length ? dirMatch : candidates;
  pool.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
  return pool[0] || null;
}

export function installSmartHoverWheelRouter() {
  if (hoverWheelRouterInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
  hoverWheelRouterInstalled = true;

  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    const dy = wheelDeltaYPx(e, null);
    const dx = e.deltaX || 0;
    if (Math.abs(dy) < 0.5 && Math.abs(dx) < 0.5) return;

    const x = Number.isFinite(e.clientX) && (e.clientX !== 0 || e.clientY !== 0)
      ? e.clientX
      : window.innerWidth * 0.5;
    const y = Number.isFinite(e.clientY) && (e.clientX !== 0 || e.clientY !== 0)
      ? e.clientY
      : window.innerHeight * 0.5;

    let hitPath = [];
    if (typeof document.elementsFromPoint === 'function') {
      hitPath = document.elementsFromPoint(x, y);
    }
    if (!hitPath.length && e.target && e.target.nodeType === 1) {
      let cur = e.target;
      while (cur && cur.nodeType === 1) {
        hitPath.push(cur);
        cur = cur.parentElement;
      }
    }

    let uiHost = null;
    let directScroller = null;
    let anyDirectScrollable = null;

    for (const node of hitPath) {
      if (!node || node.nodeType !== 1) continue;
      // Let interactive 3D sub-canvases (e.g. 3D gear turntable, 3D map) handle their own zoom
      if (node.tagName === 'CANVAS' && node.id !== 'gl') {
        const cs = window.getComputedStyle(node);
        if (cs.pointerEvents !== 'none') return;
      }
      if (node.id === 'gl') break;
      if (Math.abs(dy) >= Math.abs(dx) && isVerticallyScrollable(node)) {
        if (!anyDirectScrollable) anyDirectScrollable = node;
        if (!directScroller && canScrollInDir(node, dy)) directScroller = node;
      }
      if (!uiHost && node.matches && node.matches(HOVER_WHEEL_HOST_SEL)) {
        uiHost = node;
        // Stop walking outward past the active modal/panel host so outer backdrops (.modal / #title) never steal scroll!
        break;
      }
    }

    // If wheel fell outside direct hit elements while a full-screen modal / cook picker is open, bind to active modal
    if (!uiHost) {
      const openOverlay = document.querySelector('#izakaya-modal:not(.hidden), .modal .paper, #cookui.pick:not(.hidden)');
      if (openOverlay) uiHost = openOverlay;
    }

    // Pure 3D gameplay / 3D pond water background: leave #gl camera zoom untouched
    if (!uiHost && !directScroller && !anyDirectScrollable) return;

    if (directScroller) {
      // Trusted browser wheel events natively smooth-scroll `directScroller`; untrusted synthetic events need scrollTop update
      if (!e.isTrusted) {
        directScroller.scrollTop += wheelDeltaYPx(e, directScroller);
        e.preventDefault();
      }
      e.stopPropagation();
      return;
    }

    const fallbackScroller = findPrimaryScrollerInHost(uiHost, dy) || anyDirectScrollable;
    if (fallbackScroller) {
      fallbackScroller.scrollTop += wheelDeltaYPx(e, fallbackScroller);
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Over a UI panel that has no overflow: still block #gl behind it from zooming the 3D camera
    if (uiHost) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true, passive: false });
}

function refreshRangesIn(node) {
  if (!node || node.nodeType !== 1) return;
  if (node.matches && node.matches('input[type="range"]')) syncRangeFill(node);
  if (node.querySelectorAll) {
    for (const r of node.querySelectorAll('input[type="range"]')) syncRangeFill(r);
  }
}

export function initSlimUI() {
  if (typeof document === 'undefined') return;
  const saved = readSavedAccentState();
  committedAccent = saved.accent;
  accentLocked = saved.locked;
  applyRootAccent(committedAccent, false);
  injectSlimStyles();
  warmCoreGameFonts();
  installSmartHoverWheelRouter();

  if (slimObserverInstalled) return;
  slimObserverInstalled = true;

  // Keep range track fills accurate as sliders move or appear
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.type === 'range') syncRangeFill(t);
  }, { passive: true });

  // Gentle spring pop when clicking segmented pills inside modals
  document.addEventListener('click', (e) => {
    const segBtn = e.target && e.target.closest && e.target.closest('#ui .modal .seg button');
    if (segBtn && !segBtn.disabled) {
      springPop(segBtn, 0.94, 1.04);
    }
  }, { passive: true });

  const bootBody = () => {
    if (!document.body) return;
    refreshRangesIn(document.body);
    const mo = new MutationObserver((records) => {
      for (const rec of records) {
        for (const n of rec.addedNodes) {
          if (n.nodeType === 1) refreshRangesIn(n);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  };

  if (document.body) bootBody();
  else window.addEventListener('DOMContentLoaded', bootBody, { once: true });
}

/* ---------- Highlight Smooth-Window Tour Engine (ported from slim-web-design/templates/tour) ---------- */
const KNOWN_TOUR_SCROLLERS = '.izk-scroll, .arm-scroll, .dg-detail, .dg-gallery, .dg-curios-pane, .dg-workspace, .aq-list, .so-panel, .paper';
let activeSlimTourInstance = null;
let slimTourMaskSeq = 0;

export function isSlimTourAutoBlocked() {
  if (typeof window === 'undefined') return true;
  if (window.__FIDA_FAST_TEST__) return true;
  try {
    const sp = new URLSearchParams(window.location.search || '');
    if (sp.has('probe')) return true;
  } catch (_) { /* ignore */ }
  return false;
}

function escTourHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function findTourScrollParent(el) {
  if (!el || typeof getComputedStyle !== 'function') return null;
  let fallback = null;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    const oy = cs.overflowY;
    const canScroll = oy === 'auto' || oy === 'scroll' || oy === 'overlay';
    if (canScroll && p.scrollHeight > p.clientHeight + 2) return p;
    if (!fallback && canScroll && p.matches && p.matches(KNOWN_TOUR_SCROLLERS)) fallback = p;
  }
  if (fallback && fallback.scrollHeight > fallback.clientHeight + 1) return fallback;
  const root = document.scrollingElement || document.documentElement;
  if (root && root.scrollHeight > window.innerHeight + 2) return null;
  return fallback;
}

function tourScrollGoal(tg, sp) {
  if (!tg || !tg.isConnected) return 0;
  const tr = tg.getBoundingClientRect();
  if (sp && sp !== document.body && sp !== document.documentElement) {
    const sr = sp.getBoundingClientRect();
    const vh = sp.clientHeight;
    const max = Math.max(0, sp.scrollHeight - vh);
    const cur = sp.scrollTop;
    const top = (tr.top - sr.top) + cur;
    const bot = top + tr.height;
    const margin = Math.min(54, Math.max(18, vh * 0.14));
    if (top >= cur + margin && bot <= cur + vh - margin) return cur;
    const g = tr.height < vh - margin * 2 ? top - (vh - tr.height) / 2 : top - margin;
    return Math.max(0, Math.min(max, g));
  }
  const vh = window.innerHeight;
  const max = Math.max(0, document.documentElement.scrollHeight - vh);
  const cur = window.scrollY || 0;
  const top = tr.top + cur;
  const bot = top + tr.height;
  if (top >= cur + 70 && bot <= cur + vh - 70) return cur;
  const g = tr.height < vh - 160 ? top - (vh - tr.height) / 2 : top - 80;
  return Math.max(0, Math.min(max, g));
}

export function createSlimTour(opt = {}) {
  injectSlimStyles();
  const steps = Array.isArray(opt.steps) ? opt.steps : [];
  const isZh = () => {
    if (typeof opt.zh === 'function') return !!opt.zh();
    if (typeof opt.zh === 'boolean') return opt.zh;
    return true;
  };
  const labelsNow = () => {
    const zh = isZh();
    return Object.assign(
      zh
        ? { back: '上一步', next: '下一步', done: '完成', skip: '跳过导览', end: '关闭导览' }
        : { back: 'Back', next: 'Next', done: 'Done', skip: 'Skip tour', end: 'End tour' },
      opt.labels || {}
    );
  };

  const T = {
    active: false,
    i: 0,
    seq: 0,
    dir: 1,
    box: null,
    doc: null,
    docSp: undefined,
    cp: null,
    raf: 0,
    target: null,
    scrollParent: null,
    sgoal: null,
    scur: 0,
    userScroll: false
  };
  let veil = null, cut = null, ring = null, card = null;
  const maskId = `sl-tour-mask-${++slimTourMaskSeq}`;

  const onUserScroll = () => {
    if (T.active) T.userScroll = true;
  };

  function resolveTarget(step) {
    if (!step) return null;
    if (typeof step.target === 'function') {
      const el = step.target();
      if (el && el.nodeType === 1) return el;
    } else if (step.target && step.target.nodeType === 1) {
      return step.target;
    }
    if (step.sel) {
      const root = (opt.scopeEl && opt.scopeEl.isConnected) ? opt.scopeEl : document;
      return root.querySelector(step.sel) || document.querySelector(step.sel);
    }
    return null;
  }

  function mount() {
    veil = document.createElement('div');
    veil.className = 'sl-tour-veil tour-veil';
    veil.innerHTML = `<svg><defs><mask id="${maskId}"><rect width="100%" height="100%" fill="#fff"/><rect class="cut" fill="#000"/></mask></defs><rect width="100%" height="100%" fill="rgba(16, 38, 60, .44)" mask="url(#${maskId})"/></svg>`;
    cut = veil.querySelector('.cut');

    ring = document.createElement('div');
    ring.className = 'sl-tour-ring tour-ring';

    card = document.createElement('div');
    card.className = 'sl-tour-card tour-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');

    veil.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!T.active) return;
      if (opt.veilClick === 'close') api.end(false);
      else if (T.i >= steps.length - 1) api.end(true);
      else api.go(1);
    });
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

    document.body.append(veil, ring, card);
    requestAnimationFrame(() => {
      if (!T.active) return;
      [veil, ring, card].forEach((n) => n && n.classList.add('in'));
    });
  }

  function want() {
    const tg = T.target;
    const pad = Number.isFinite(opt.pad) ? opt.pad : 8;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    if (!tg) {
      return T.box ? null : { x: vw / 2 - 60, y: vh / 2 - 40, w: 120, h: 80, r: 30 };
    }
    if (!tg.isConnected) return null;
    const r = tg.getBoundingClientRect();
    if (r.width < 2 && r.height < 2) return null;
    const rawRad = parseFloat(getComputedStyle(tg).borderTopLeftRadius) || 10;
    const rad = Math.min(30, rawRad + pad);
    let x0 = r.left - pad;
    let y0 = r.top - pad;
    let x1 = r.right + pad;
    let y1 = r.bottom + pad;
    x0 = Math.max(4, x0);
    y0 = Math.max(4, y0);
    x1 = Math.min(vw - 4, Math.max(x0 + 16, x1));
    y1 = Math.min(vh - 4, Math.max(y0 + 16, y1));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: rad };
  }

  function cardWant(b) {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const cw = (card && card.offsetWidth) || Math.min(320, vw - 24);
    const ch = (card && card.offsetHeight) || 196;
    const m = 16;
    const room = {
      right: vw - (b.x + b.w),
      left: b.x,
      bottom: vh - (b.y + b.h),
      top: b.y
    };
    let x, y;
    if (room.right >= cw + m * 2) { x = b.x + b.w + m; y = b.y; }
    else if (room.left >= cw + m * 2) { x = b.x - cw - m; y = b.y; }
    else if (room.bottom >= ch + m * 2) { x = b.x; y = b.y + b.h + m; }
    else if (room.top >= ch + m * 2) { x = b.x; y = b.y - ch - m; }
    else { x = vw - cw - 16; y = vh - ch - 24; }
    return {
      x: Math.max(12, Math.min(x, vw - cw - 12)),
      y: Math.max(12, Math.min(y, vh - ch - 12))
    };
  }

  function loop() {
    if (T.raf) return;
    let prev = performance.now();
    const v = { x: 0, y: 0, w: 0, h: 0, r: 0 };
    const cv = { x: 0, y: 0 };
    const sv = { scur: 0 };
    const W = (2 * Math.PI) / 560;
    const spring = (o, vel, key, target, dt) => {
      const d = o[key] - target;
      const a = -W * W * d - 2 * W * vel[key];
      vel[key] += a * dt;
      o[key] += vel[key] * dt;
    };

    const frame = (now) => {
      if (!T.active) { T.raf = 0; return; }
      if (opt.scopeEl && !opt.scopeEl.isConnected) {
        api.end(false);
        return;
      }
      const dt = Math.min(34, Math.max(1, now - prev));
      prev = now;

      const sp = (T.scrollParent && T.scrollParent.isConnected) ? T.scrollParent : null;
      const getSX = () => (sp ? sp.scrollLeft : (window.scrollX || 0));
      const getSY = () => (sp ? sp.scrollTop : (window.scrollY || 0));
      const setSY = (val) => {
        if (sp) sp.scrollTop = val;
        else window.scrollTo(window.scrollX || 0, val);
      };

      let to = want();
      if (!to) {
        if (T.box) T.doc = { ...T.box, x: T.box.x + getSX(), y: T.box.y + getSY() };
        for (const k of ['x', 'y', 'w', 'h', 'r']) v[k] = 0;
        sv.scur = 0;
        T.sgoal = null;
      } else {
        if (T.docSp !== sp || !T.doc) {
          T.doc = T.box
            ? { ...T.box, x: T.box.x + getSX(), y: T.box.y + getSY() }
            : { x: to.x + to.w / 2 + getSX(), y: to.y + to.h / 2 + getSY(), w: 0, h: 0, r: to.r };
          T.docSp = sp;
        }
        if (T.sgoal == null) {
          T.sgoal = tourScrollGoal(T.target, sp);
          T.scur = getSY();
        }
        if (prefersReducedMotion()) {
          T.scur = T.sgoal;
        } else {
          spring(T, sv, 'scur', T.sgoal, dt);
        }
        if (!T.userScroll && Math.abs(T.scur - getSY()) > 0.45) {
          setSY(T.scur);
          to = want() || to;
        }
        const tdoc = { ...to, x: to.x + getSX(), y: to.y + getSY() };
        if (prefersReducedMotion()) {
          Object.assign(T.doc, tdoc);
        } else {
          for (const k of ['x', 'y', 'w', 'h', 'r']) spring(T.doc, v, k, tdoc[k], dt);
        }
      }

      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const d = T.doc || { x: vw / 2 + getSX(), y: vh / 2 + getSY(), w: 0, h: 0, r: 30 };
      const b = { x: d.x - getSX(), y: d.y - getSY(), w: Math.max(0, d.w), h: Math.max(0, d.h), r: Math.max(0, d.r) };
      T.box = b;

      if (cut) {
        cut.setAttribute('x', b.x.toFixed(1));
        cut.setAttribute('y', b.y.toFixed(1));
        cut.setAttribute('width', b.w.toFixed(1));
        cut.setAttribute('height', b.h.toFixed(1));
        cut.setAttribute('rx', b.r.toFixed(1));
      }
      if (ring) {
        ring.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
        ring.style.width = `${b.w.toFixed(1)}px`;
        ring.style.height = `${b.h.toFixed(1)}px`;
        ring.style.borderRadius = `${b.r.toFixed(1)}px`;
        ring.style.opacity = T.target ? '' : '0';
      }

      const c = cardWant(to || b);
      const cp = T.cp || { ...c };
      if (prefersReducedMotion()) {
        Object.assign(cp, c);
      } else {
        spring(cp, cv, 'x', c.x, dt);
        spring(cp, cv, 'y', c.y, dt);
      }
      T.cp = cp;
      if (card) {
        card.style.transform = `translate(${cp.x.toFixed(1)}px, ${cp.y.toFixed(1)}px)`;
      }
      T.raf = requestAnimationFrame(frame);
    };
    T.raf = requestAnimationFrame(frame);
  }

  function fill(s) {
    if (!card || !ring) return;
    ring.classList.remove('pulse');
    void ring.offsetWidth;
    ring.classList.add('pulse');
    const L = labelsNow();
    const n = steps.length;
    const last = T.i === n - 1;
    const title = typeof s.title === 'function' ? s.title() : s.title;
    const body = typeof s.body === 'function' ? s.body() : s.body;
    card.innerHTML = `<button type="button" class="sl-tour-x tour-x" data-a="end" aria-label="${escTourHtml(L.end)}">×</button>
      <h4>${escTourHtml(title)}</h4>
      <p>${body || ''}</p>
      <div class="sl-tour-row tour-row">
        <span class="sl-tour-prog tour-prog">
          <span>${T.i + 1} / ${n}</span>
          <span class="sl-tour-dots tour-dots">${steps.map((_, k) => `<i class="${k === T.i ? 'on' : ''}"></i>`).join('')}</span>
        </span>
        <span style="flex:1"></span>
        ${T.i > 0 ? `<button type="button" class="sl-tour-btn tour-btn ghost" data-a="back">${escTourHtml(L.back)}</button>` : ''}
        <button type="button" class="sl-tour-btn tour-btn primary" data-a="next">${escTourHtml(last ? L.done : L.next)}</button>
      </div>
      ${last ? '' : `<button type="button" class="sl-tour-skip tour-skip" data-a="end">${escTourHtml(L.skip)}</button>`}`;

    card.onclick = (e) => {
      e.stopPropagation();
      const btn = e.target && e.target.closest && e.target.closest('[data-a]');
      if (!btn) return;
      const act = btn.dataset.a;
      if (act === 'end') api.end(false);
      else if (act === 'back') api.go(-1);
      else if (act === 'next') (last ? api.end(true) : api.go(1));
    };

    if (opt.storageKey) {
      try { localStorage.setItem(opt.storageKey, JSON.stringify({ step: T.i, done: false })); } catch (_) { /* ignore */ }
    }
  }

  async function show() {
    if (!T.active || !steps.length) return;
    const s = steps[T.i];
    const seq0 = ++T.seq;
    if (s.before) {
      T.target = null;
      await s.before();
      if (!T.active || seq0 !== T.seq) return;
    }
    const target = resolveTarget(s);
    if ((s.sel || s.target) && !target) {
      const nx = T.i + T.dir;
      if (nx >= 0 && nx < steps.length) {
        T.i = nx;
        return show();
      }
    }
    const seq = ++T.seq;
    T.target = target;
    T.scrollParent = target ? findTourScrollParent(target) : null;
    T.sgoal = null;
    T.userScroll = false;

    if (card) {
      const firstShow = !card.innerHTML;
      if (firstShow || prefersReducedMotion()) {
        fill(s);
        card.classList.remove('swap');
      } else {
        card.classList.add('swap');
        setTimeout(() => {
          if (T.active && seq === T.seq && card) {
            fill(s);
            card.classList.remove('swap');
          }
        }, 180);
      }
    }
    loop();
  }

  function onKey(e) {
    if (!T.active) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      api.end(false);
    } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (T.i >= steps.length - 1) api.end(true);
      else api.go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (T.i > 0) api.go(-1);
    }
  }

  const api = {
    get active() { return T.active; },
    get index() { return T.i; },
    get stepCount() { return steps.length; },
    start(i = 0, startOpts = {}) {
      if (!steps.length || typeof document === 'undefined') return api;
      if ((startOpts && startOpts.auto) && isSlimTourAutoBlocked()) return api;
      if (activeSlimTourInstance && activeSlimTourInstance !== api && activeSlimTourInstance.active) {
        activeSlimTourInstance.end(false);
      }
      activeSlimTourInstance = api;
      if (!T.active) {
        T.active = true;
        T.box = null;
        T.doc = null;
        T.docSp = undefined;
        T.cp = null;
        mount();
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('wheel', onUserScroll, { passive: true, capture: true });
        window.addEventListener('touchmove', onUserScroll, { passive: true, capture: true });
      }
      T.i = Math.max(0, Math.min(steps.length - 1, Number(i) || 0));
      T.dir = 1;
      void show();
      return api;
    },
    next() {
      if (!T.active) return api;
      if (T.i >= steps.length - 1) return api.end(true);
      return api.go(1);
    },
    prev() {
      if (!T.active || T.i <= 0) return api;
      return api.go(-1);
    },
    go(d) {
      if (!T.active || !steps.length) return api;
      T.dir = d >= 0 ? 1 : -1;
      T.i = Math.max(0, Math.min(steps.length - 1, T.i + d));
      void show();
      return api;
    },
    end(done = false) {
      if (!T.active) return api;
      T.active = false;
      T.seq++;
      if (T.raf) {
        cancelAnimationFrame(T.raf);
        T.raf = 0;
      }
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onUserScroll, { capture: true });
      window.removeEventListener('touchmove', onUserScroll, { capture: true });
      if (activeSlimTourInstance === api) activeSlimTourInstance = null;

      const els = [veil, ring, card].filter(Boolean);
      veil = ring = card = cut = null;
      els.forEach((n) => n.classList.remove('in'));
      const rmDelay = prefersReducedMotion() ? 0 : 250;
      if (rmDelay === 0) els.forEach((n) => n.remove());
      else setTimeout(() => els.forEach((n) => n.remove()), rmDelay);

      if (opt.storageKey) {
        try { localStorage.setItem(opt.storageKey, JSON.stringify({ step: T.i, done: !!done })); } catch (_) { /* ignore */ }
      }
      if (typeof opt.onEnd === 'function') opt.onEnd(!!done);
      return api;
    }
  };

  if (opt.autoStart && !isSlimTourAutoBlocked()) {
    api.start(0, { auto: true });
  }
  return api;
}

if (typeof window !== 'undefined') {
  window.__fidaCreateSlimTour = createSlimTour;
  if (!window.Tour) window.Tour = createSlimTour;
}

initSlimUI();
