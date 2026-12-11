import { bus, clamp } from './core_slimshi.js';
import { save } from './profile_slimshi.js';

export const CONTROL_SCHEMES_SLIMSHI = ['auto', 'kbmouse', 'keyboard', 'mouse', 'touch', 'gamepad'];

export const CONTROL_MODE_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 9.2h9.6a4.2 4.2 0 0 1 4.1 4.9l-.6 2.7a2.8 2.8 0 0 1-2.7 2.2h-1.6a2 2 0 0 1-1.8-1.1l-.7-1.4H10.5l-.7 1.4A2 2 0 0 1 7 19h-1.6a2.8 2.8 0 0 1-2.7-2.2l-.6-2.7a4.2 4.2 0 0 1 4.1-4.9Z"/><path d="M8.2 12.6h2.3M9.35 11.45v2.3M15.9 12.15h.01M17.55 13.8h.01"/></svg>';

const LABELS = {
  auto: {
    zh: '🤖 智能识别(推荐)',
    en: '🤖 Smart Auto',
    shortZh: '智能',
    shortEn: 'Auto',
    liveZh: '智能识别 · 含折叠屏',
    liveEn: 'Smart Auto · Foldables'
  },
  kbmouse: {
    zh: '🖱️+⌨️ 键鼠结合',
    en: '🖱️+⌨️ Mouse + Keyboard',
    shortZh: '键鼠',
    shortEn: 'M+K',
    liveZh: '键鼠结合',
    liveEn: 'Mouse + Keyboard'
  },
  keyboard: {
    zh: '⌨️ 纯键盘',
    en: '⌨️ Keyboard Only',
    shortZh: '纯键盘',
    shortEn: 'Keyboard',
    liveZh: '纯键盘模式',
    liveEn: 'Keyboard Only'
  },
  mouse: {
    zh: '🖱️ 纯鼠标单手',
    en: '🖱️ Mouse Only',
    shortZh: '纯鼠标',
    shortEn: 'Mouse',
    liveZh: '纯鼠标单手',
    liveEn: 'Mouse Only'
  },
  touch: {
    zh: '📱 手机/折叠屏触屏',
    en: '📱 Touch / Foldable',
    shortZh: '触屏',
    shortEn: 'Touch',
    liveZh: '触屏摇杆',
    liveEn: 'Touch Rig'
  },
  gamepad: {
    zh: '🎮 游戏手柄(震动)',
    en: '🎮 Gamepad + Haptics',
    shortZh: '手柄',
    shortEn: 'Pad',
    liveZh: '手柄操控',
    liveEn: 'Gamepad'
  }
};

const GUIDE_ROWS = {
  zh: {
    kbmouse: [
      ['瞄准', '鼠标 / WASD / 方向键'],
      ['抛竿', '按住左键 / J 蓄力，松开抛投'],
      ['收线/逗饵', '按住左键 / J 收线，右键 / K 抽停，滚轮 / 1-5 调速'],
      ['刺鱼', '左键 / J / 空格'],
      ['遛鱼', '左键 / J 收线，右键 / K 顶竿，A/D 侧拉，Q/E 泄力'],
      ['起鱼', '空格']
    ],
    keyboard: [
      ['瞄准', 'WASD / 方向键'],
      ['抛竿', '按住 J / 空格 蓄力，松开抛投'],
      ['收线/逗饵', '按住 J 收线，K 抽竿，1-5 速比，Z/X 钓深'],
      ['刺鱼', 'J / 空格'],
      ['遛鱼', '按住 J 收线，K 顶竿，A/D / 方向键侧拉，Q/E 泄力'],
      ['起鱼', '空格']
    ],
    mouse: [
      ['瞄准', '移动鼠标，必要时点击屏上功能芯片'],
      ['抛竿', '按住左键蓄力，松开抛投'],
      ['收线/逗饵', '按住左键收线，右键抽停，滚轮调速，点击芯片放线/换组'],
      ['刺鱼', '左键 / 右下大钮 / 右键快击'],
      ['遛鱼', '按住左键收线，按住右键顶竿，移动鼠标侧拉，拖滑条调泄力'],
      ['起鱼', '点右下大钮 / 右键']
    ],
    touch: [
      ['瞄准', '左摇杆瞄准/侧拉'],
      ['抛竿', '按住右大键蓄力，松开抛投'],
      ['收线/逗饵', '按住右大键收线，点副键抽停，滑条调速比/钓深'],
      ['刺鱼', '金色大键 / 右大键'],
      ['遛鱼', '左摇杆反拉，右大键收线，副键顶竿，滑条调泄力'],
      ['起鱼', '金色大键']
    ],
    gamepad: [
      ['瞄准', '左摇杆瞄准/侧拉，右摇杆环视'],
      ['抛竿', '按住 RT 蓄力，松开抛投'],
      ['收线/逗饵', '按住 RT 收线，LT 抽停，十字键↑↓调速'],
      ['刺鱼', 'A 键 / RT'],
      ['遛鱼', 'RT 收线，LT 顶竿，左摇杆侧拉，LB/RB 泄力'],
      ['起鱼', 'A 键']
    ]
  },
  en: {
    kbmouse: [
      ['Aim', 'Mouse / WASD / Arrows'],
      ['Cast', 'Hold LMB / J, release to cast'],
      ['Retrieve', 'Hold LMB / J, RMB / K twitch, Wheel / 1-5 speed'],
      ['Hookset', 'LMB / J / Space'],
      ['Fight', 'LMB / J reel, RMB / K pump, A/D steer, Q/E drag'],
      ['Land', 'Space']
    ],
    keyboard: [
      ['Aim', 'WASD / Arrows'],
      ['Cast', 'Hold J / Space, release to cast'],
      ['Retrieve', 'Hold J, K twitch, 1-5 gear, Z/X depth'],
      ['Hookset', 'J / Space'],
      ['Fight', 'Hold J, K pump, A/D steer, Q/E drag'],
      ['Land', 'Space']
    ],
    mouse: [
      ['Aim', 'Move mouse and click HUD helper chips'],
      ['Cast', 'Hold LMB, release to cast'],
      ['Retrieve', 'Hold LMB reel, RMB twitch, Wheel speed, click chips for rig/line actions'],
      ['Hookset', 'LMB / big button / quick RMB'],
      ['Fight', 'Hold LMB reel, hold RMB pump, move mouse steer, drag slider for drag'],
      ['Land', 'Big button / RMB']
    ],
    touch: [
      ['Aim', 'Left stick aim / counter-pull'],
      ['Cast', 'Hold big action key, release to cast'],
      ['Retrieve', 'Hold big key to reel, aux key to twitch, sliders for gear/depth'],
      ['Hookset', 'Gold big key / action key'],
      ['Fight', 'Left stick steer, big key reel, aux key pump, drag slider'],
      ['Land', 'Gold big key']
    ],
    gamepad: [
      ['Aim', 'Left stick aim / steer, right stick look'],
      ['Cast', 'Hold RT to load, release to cast'],
      ['Retrieve', 'Hold RT to reel, LT twitch, D-Pad ↑↓ speed'],
      ['Hookset', 'A / RT'],
      ['Fight', 'RT reel, LT pump, left stick steer, LB/RB drag'],
      ['Land', 'A Button']
    ]
  }
};

const TOKEN_LABELS = {
  kbmouse: {
    zh: {
      'hold:LMB': '按住左键 / J',
      LMB: '左键 / J',
      RMB: '右键 / K',
      Mouse: '鼠标 / WASD',
      Wheel: '滚轮 / 1-5',
      Space: '空格',
      F: 'F',
      'hold:F': '按住 F',
      Q: 'Q',
      E: 'E',
      Z: 'Z',
      X: 'X',
      B: 'B',
      V: 'V',
      R: 'R',
      T: 'T',
      C: 'C',
      J: 'J',
      K: 'K',
      A: 'A',
      D: 'D',
      W: 'W',
      S: 'S',
      ArrowLeft: '←',
      ArrowRight: '→',
      ArrowUp: '↑',
      ArrowDown: '↓'
    },
    en: {
      'hold:LMB': 'Hold LMB / J',
      LMB: 'LMB / J',
      RMB: 'RMB / K',
      Mouse: 'Mouse / WASD',
      Wheel: 'Wheel / 1-5',
      Space: 'Space',
      F: 'F',
      'hold:F': 'Hold F',
      Q: 'Q',
      E: 'E',
      Z: 'Z',
      X: 'X',
      B: 'B',
      V: 'V',
      R: 'R',
      T: 'T',
      C: 'C',
      J: 'J',
      K: 'K',
      A: 'A',
      D: 'D',
      W: 'W',
      S: 'S',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      ArrowUp: 'Up',
      ArrowDown: 'Down'
    }
  },
  keyboard: {
    zh: {
      'hold:LMB': '按住 J / 空格',
      LMB: 'J / 空格',
      RMB: 'K',
      Mouse: 'WASD / 方向键',
      Wheel: '1-5 / Z·X',
      Space: '空格',
      F: 'F',
      'hold:F': '按住 F',
      Q: 'Q',
      E: 'E',
      Z: 'Z',
      X: 'X',
      B: 'B',
      V: 'V',
      R: 'R',
      T: 'T',
      C: 'C',
      J: 'J',
      K: 'K',
      A: 'A',
      D: 'D',
      W: 'W',
      S: 'S',
      ArrowLeft: '←',
      ArrowRight: '→',
      ArrowUp: '↑',
      ArrowDown: '↓'
    },
    en: {
      'hold:LMB': 'Hold J / Space',
      LMB: 'J / Space',
      RMB: 'K',
      Mouse: 'WASD / Arrows',
      Wheel: '1-5 / Z·X',
      Space: 'Space',
      F: 'F',
      'hold:F': 'Hold F',
      Q: 'Q',
      E: 'E',
      Z: 'Z',
      X: 'X',
      B: 'B',
      V: 'V',
      R: 'R',
      T: 'T',
      C: 'C',
      J: 'J',
      K: 'K',
      A: 'A',
      D: 'D',
      W: 'W',
      S: 'S',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      ArrowUp: 'Up',
      ArrowDown: 'Down'
    }
  },
  mouse: {
    zh: {
      'hold:LMB': '按住左键',
      LMB: '左键',
      RMB: '右键',
      Mouse: '移动鼠标',
      Wheel: '滚轮',
      Space: '右下大钮 / 右键',
      F: '放线芯片',
      'hold:F': '按住放线芯片',
      Q: '泄力-',
      E: '泄力+',
      Z: '浅一点',
      X: '深一点',
      B: '换钓组',
      V: '换饵',
      R: '换冰洞',
      T: '跑向冰旗',
      C: '水下镜',
      J: '左键',
      K: '右键',
      A: '左拉',
      D: '右拉',
      W: '上抬',
      S: '下压',
      ArrowLeft: '左',
      ArrowRight: '右',
      ArrowUp: '上',
      ArrowDown: '下'
    },
    en: {
      'hold:LMB': 'Hold LMB',
      LMB: 'LMB',
      RMB: 'RMB',
      Mouse: 'Move Mouse',
      Wheel: 'Wheel',
      Space: 'Big Button / RMB',
      F: 'Let-out Chip',
      'hold:F': 'Hold Let-out',
      Q: 'Drag -',
      E: 'Drag +',
      Z: 'Shallower',
      X: 'Deeper',
      B: 'Swap Rig',
      V: 'Swap Bait',
      R: 'Move Hole',
      T: 'Run To Flag',
      C: 'Lure Cam',
      J: 'LMB',
      K: 'RMB',
      A: 'Pull L',
      D: 'Pull R',
      W: 'Lift',
      S: 'Drop',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      ArrowUp: 'Up',
      ArrowDown: 'Down'
    }
  },
  touch: {
    zh: {
      'hold:LMB': '按住右大键',
      LMB: '点右大键',
      RMB: '点副键',
      Mouse: '左摇杆',
      Wheel: '速比/钓深滑条',
      Space: '金色大键',
      F: '放线小键',
      'hold:F': '按住放线小键',
      Q: '泄力-',
      E: '泄力+',
      Z: '浅一点',
      X: '深一点',
      B: '换钓组芯片',
      V: '换饵芯片',
      R: '换冰洞键',
      T: '冰旗冲刺键',
      C: '镜头键',
      J: '右大键',
      K: '副键',
      A: '左摇杆←',
      D: '左摇杆→',
      W: '左摇杆↑',
      S: '左摇杆↓',
      ArrowLeft: '左摇杆←',
      ArrowRight: '左摇杆→',
      ArrowUp: '左摇杆↑',
      ArrowDown: '左摇杆↓'
    },
    en: {
      'hold:LMB': 'Hold Big Key',
      LMB: 'Tap Big Key',
      RMB: 'Tap Aux Key',
      Mouse: 'Left Stick',
      Wheel: 'Gear/Depth Slider',
      Space: 'Gold Big Key',
      F: 'Let-out Key',
      'hold:F': 'Hold Let-out',
      Q: 'Drag -',
      E: 'Drag +',
      Z: 'Shallower',
      X: 'Deeper',
      B: 'Rig Chip',
      V: 'Bait Chip',
      R: 'Hole Key',
      T: 'Flag Sprint',
      C: 'Camera Key',
      J: 'Big Key',
      K: 'Aux Key',
      A: 'Stick Left',
      D: 'Stick Right',
      W: 'Stick Up',
      S: 'Stick Down',
      ArrowLeft: 'Stick Left',
      ArrowRight: 'Stick Right',
      ArrowUp: 'Stick Up',
      ArrowDown: 'Stick Down'
    }
  },
  gamepad: {
    zh: {
      'hold:LMB': '按住 RT',
      LMB: 'RT / A',
      RMB: 'LT',
      Mouse: '左摇杆',
      Wheel: '十字键↑↓',
      Space: 'A 键',
      F: 'B 键',
      'hold:F': '按住 B',
      Q: 'LB',
      E: 'RB',
      Z: '十字键←',
      X: '十字键→',
      B: '十字键←',
      V: '十字键→',
      R: 'X 键',
      T: 'Y 键',
      C: 'Y 键',
      J: 'RT / A',
      K: 'LT',
      A: '左摇杆←',
      D: '左摇杆→',
      W: '左摇杆↑',
      S: '左摇杆↓',
      ArrowLeft: '左摇杆←',
      ArrowRight: '左摇杆→',
      ArrowUp: '左摇杆↑',
      ArrowDown: '左摇杆↓'
    },
    en: {
      'hold:LMB': 'Hold RT',
      LMB: 'RT / A',
      RMB: 'LT',
      Mouse: 'Left Stick',
      Wheel: 'D-Pad Up/Down',
      Space: 'A Button',
      F: 'B Button',
      'hold:F': 'Hold B',
      Q: 'LB',
      E: 'RB',
      Z: 'D-Pad Left',
      X: 'D-Pad Right',
      B: 'D-Pad Left',
      V: 'D-Pad Right',
      R: 'X Button',
      T: 'Y Button',
      C: 'Y Button',
      J: 'RT / A',
      K: 'LT',
      A: 'Stick Left',
      D: 'Stick Right',
      W: 'Stick Up',
      S: 'Stick Down',
      ArrowLeft: 'Stick Left',
      ArrowRight: 'Stick Right',
      ArrowUp: 'Stick Up',
      ArrowDown: 'Stick Down'
    }
  }
};

function langKey(lang = 'zh') {
  return lang === 'en' ? 'en' : 'zh';
}

function mediaMatch(query) {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  } catch (_) {
    return false;
  }
}

export function normalizeControlSchemeSlimshi(value) {
  return CONTROL_SCHEMES_SLIMSHI.includes(value) ? value : 'auto';
}

export function ensureControlSchemeProfileSlimshi(profile) {
  if (!profile || !profile.settings) return 'auto';
  const next = normalizeControlSchemeSlimshi(profile.settings.controlScheme || 'auto');
  if (profile.settings.controlScheme !== next) profile.settings.controlScheme = next;
  return next;
}

export function isFoldableTouchViewportSlimshi(width, height, touchCapable = true) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(1, Number(height) || 1);
  if (!touchCapable) return false;
  const ratio = w / h;
  return w >= 700 && w <= 1180 && ratio >= 0.72 && ratio <= 1.38;
}

export function isTouchEffectiveSchemeSlimshi(scheme) {
  return normalizeControlSchemeSlimshi(scheme) === 'touch';
}

export function controlSchemeMetaSlimshi(scheme, lang = 'zh') {
  const key = normalizeControlSchemeSlimshi(scheme);
  const lk = langKey(lang);
  return {
    id: key,
    label: LABELS[key][lk],
    short: LABELS[key][lk === 'en' ? 'shortEn' : 'shortZh'],
    live: LABELS[key][lk === 'en' ? 'liveEn' : 'liveZh']
  };
}

export function controlSchemeShortLabelSlimshi(scheme, lang = 'zh') {
  return controlSchemeMetaSlimshi(scheme, lang).short;
}

export function controlTokenLabelSlimshi(token, lang = 'zh', scheme = 'kbmouse') {
  const lk = langKey(lang);
  const sk = normalizeControlSchemeSlimshi(scheme) === 'auto' ? 'kbmouse' : normalizeControlSchemeSlimshi(scheme);
  const map = TOKEN_LABELS[sk] && TOKEN_LABELS[sk][lk];
  if (map && map[token]) return map[token];
  const raw = String(token || '');
  if (!raw) return '';
  if (raw.startsWith('hold:')) {
    const tail = raw.slice(5);
    const base = (map && map[tail]) || tail;
    return lk === 'zh' ? `按住 ${base}` : `Hold ${base}`;
  }
  return (map && map[raw]) || raw;
}

export function controlGuideRowsSlimshi(lang = 'zh', scheme = 'kbmouse') {
  const lk = langKey(lang);
  const sk = normalizeControlSchemeSlimshi(scheme) === 'auto' ? 'kbmouse' : normalizeControlSchemeSlimshi(scheme);
  return (GUIDE_ROWS[lk][sk] || GUIDE_ROWS[lk].kbmouse).map(([phase, how]) => ({ phase, how }));
}

export function showKeyboardCapsSlimshi(scheme) {
  const sk = normalizeControlSchemeSlimshi(scheme);
  return sk === 'kbmouse' || sk === 'keyboard';
}

export function showMouseCapsSlimshi(scheme) {
  const sk = normalizeControlSchemeSlimshi(scheme);
  return sk === 'kbmouse' || sk === 'mouse';
}

export function isGamepadEffectiveSchemeSlimshi(scheme) {
  return normalizeControlSchemeSlimshi(scheme) === 'gamepad';
}

const CTRLMODE_FIT_CSS = `
#ui .ctrlmode-options{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#ui .ctrlmode-card{min-width:0;min-height:88px}
@media (max-width:420px),(max-height:720px){
  #ui .ctrlmode-sheet{gap:8px}
  #ui .ctrlmode-summary{padding:8px 10px;gap:6px}
  #ui .ctrlmode-summary b{font-size:13px}
  #ui .ctrlmode-summary p{font-size:11px;line-height:1.4;margin:3px 0 0}
  #ui .ctrlmode-live{padding:6px 9px;font-size:11px}
  #ui .ctrlmode-options{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  #ui .ctrlmode-card{min-height:52px;padding:8px 9px;gap:3px;border-radius:12px}
  #ui .ctrlmode-card .k{font-size:12.5px;line-height:1.25}
  #ui .ctrlmode-card .s{font-size:10.5px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  #ui .ctrlmode-guide{gap:5px}
  #ui .ctrlmode-row{padding:6px 8px;border-radius:10px;gap:6px}
  #ui .ctrlmode-row b,#ui .ctrlmode-row span{font-size:12px;line-height:1.4}
}
@media (max-width:380px) and (max-height:680px){
  #ui .ctrlmode-card .s{display:none}
  #ui .ctrlmode-card{min-height:40px;padding:8px}
  #ui .ctrlmode-summary p:nth-of-type(2){display:none}
}
`;

export function installCtrlmodeFitCssSlimshi() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('fida-ctrlmode-fit-slimshi')) return;
  const st = document.createElement('style');
  st.id = 'fida-ctrlmode-fit-slimshi';
  st.textContent = CTRLMODE_FIT_CSS;
  document.head.appendChild(st);
}

export function createControlModeEngineSlimshi({ game, profile }) {
  ensureControlSchemeProfileSlimshi(profile);
  installCtrlmodeFitCssSlimshi();
  const state = {
    selected: normalizeControlSchemeSlimshi(profile && profile.settings && profile.settings.controlScheme),
    effective: 'kbmouse',
    coarsePrimary: false,
    coarseAny: false,
    touchCapable: false,
    foldable: false,
    padPresent: false,
    width: 0,
    height: 0,
    lastIntent: 'kbmouse',
    lastTouchAt: -99,
    lastKbMouseAt: -99,
    lastGamepadAt: -99
  };

  const nowSec = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) * 0.001;

  const readHardware = () => {
    const coarsePrimary = mediaMatch('(pointer: coarse)');
    const coarseAny = mediaMatch('(any-pointer: coarse)') || coarsePrimary;
    const maxTouch = typeof navigator !== 'undefined' ? Math.max(0, Number(navigator.maxTouchPoints) || 0) : 0;
    const touchCapable = maxTouch > 0 || coarseAny;
    let padPresent = state.padPresent;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const list = navigator.getGamepads();
        if (list) {
          padPresent = false;
          for (let i = 0; i < list.length; i++) {
            if (list[i] && list[i].connected !== false) { padPresent = true; break; }
          }
        }
      }
    } catch (_) { /* ignore */ }
    return { coarsePrimary, coarseAny, touchCapable, padPresent };
  };

  const refreshIntent = () => {
    const inp = game && game.input;
    const t = nowSec();
    if (!(inp && inp.gpActive)) {
      const hit = (code) => !!(inp && inp.hit && inp.hit(code));
      const hasKey =
        hit('KeyJ') || hit('KeyK') || hit('Space')
        || (inp && inp.keys && (
          inp.keys.has('KeyW') || inp.keys.has('KeyA') || inp.keys.has('KeyS') || inp.keys.has('KeyD')
          || inp.keys.has('ArrowUp') || inp.keys.has('ArrowDown') || inp.keys.has('ArrowLeft') || inp.keys.has('ArrowRight')
          || inp.keys.has('KeyQ') || inp.keys.has('KeyE') || inp.keys.has('Digit1') || inp.keys.has('Digit2')
          || inp.keys.has('Digit3') || inp.keys.has('Digit4') || inp.keys.has('Digit5')
        ));
      if (hasKey || (inp && (inp.dx || inp.dy || inp.rightPressed || inp.rightReleased || inp.pressed || inp.released) && !inp.touch)) {
        state.lastIntent = 'kbmouse';
        state.lastKbMouseAt = t;
      }
    }
    if (inp && typeof inp.canvasTouchAt === 'number' && t - inp.canvasTouchAt < 1.2) {
      state.lastIntent = 'touch';
      state.lastTouchAt = t;
    }
  };

  const resolveAuto = () => {
    const t = nowSec();
    const recentGamepad = state.lastGamepadAt > 0 && (t - state.lastGamepadAt) < 2.8;
    const recentTouch = state.lastTouchAt > 0 && (t - state.lastTouchAt) < 1.8;
    const recentKbMouse = state.lastKbMouseAt > 0 && (t - state.lastKbMouseAt) < 2.4;
    if (recentGamepad && (!recentKbMouse || state.lastGamepadAt >= state.lastKbMouseAt) && (!recentTouch || state.lastGamepadAt >= state.lastTouchAt)) {
      return 'gamepad';
    }
    if (state.foldable) return 'touch';
    if (recentTouch && state.touchCapable) return 'touch';
    if (recentKbMouse) return 'kbmouse';
    if (!state.coarsePrimary) return 'kbmouse';
    return 'touch';
  };

  const applyEffective = (effective) => {
    const nextTouch = effective === 'touch';
    if (game && game.input && game.input.touch !== nextTouch) {
      game.input.touch = nextTouch;
      bus.emit('touch-mode', nextTouch);
    }
    if (game) {
      game.effectiveControlSchemeSlimshi = effective;
      game.selectedControlSchemeSlimshi = state.selected;
    }
  };

  const emitChange = () => {
    bus.emit('control-scheme-slimshi', {
      selected: state.selected,
      effective: state.effective,
      foldable: state.foldable,
      width: state.width,
      height: state.height
    });
  };

  const update = ({ width = 0, height = 0 } = {}) => {
    state.selected = normalizeControlSchemeSlimshi(profile && profile.settings && profile.settings.controlScheme);
    refreshIntent();
    const hw = readHardware();
    state.coarsePrimary = hw.coarsePrimary;
    state.coarseAny = hw.coarseAny;
    state.touchCapable = hw.touchCapable;
    state.padPresent = !!hw.padPresent;
    state.width = width || (typeof window !== 'undefined' ? window.innerWidth || 0 : 0);
    state.height = height || (typeof window !== 'undefined' ? window.innerHeight || 0 : 0);
    state.foldable = isFoldableTouchViewportSlimshi(state.width, state.height, state.touchCapable);
    const effective = state.selected === 'auto' ? resolveAuto() : state.selected;
    const changed = effective !== state.effective;
    state.effective = effective;
    applyEffective(effective);
    if (changed) emitChange();
    return effective;
  };

  const noteGamepadActivity = () => {
    state.lastGamepadAt = nowSec();
    state.lastIntent = 'gamepad';
    state.padPresent = true;
  };

  const markGamepadPresent = (on) => {
    state.padPresent = !!on;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (!e || !e.isTrusted) return;
      state.lastKbMouseAt = nowSec();
      state.lastIntent = 'kbmouse';
    }, { passive: true });
    window.addEventListener('mousemove', (e) => {
      if (!e || !e.isTrusted) return;
      if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) < 2) return;
      state.lastKbMouseAt = nowSec();
      state.lastIntent = 'kbmouse';
    }, { passive: true });
    window.addEventListener('gamepadconnected', () => {
      state.padPresent = true;
    }, { passive: true });
    window.addEventListener('gamepaddisconnected', () => {
      state.padPresent = false;
    }, { passive: true });
  }

  const setScheme = (next) => {
    const normalized = normalizeControlSchemeSlimshi(next);
    if (profile && profile.settings) {
      profile.settings.controlScheme = normalized;
    }
    state.selected = normalized;
    try { save(); } catch (_) {}
    update();
    emitChange();
  };

  update();

  return {
    state,
    update,
    setScheme,
    noteGamepadActivity,
    markGamepadPresent,
    selectedScheme: () => state.selected,
    effectiveScheme: () => state.effective,
    isTouchScheme: () => state.effective === 'touch',
    isMouseScheme: () => state.effective === 'mouse',
    isKeyboardScheme: () => state.effective === 'keyboard',
    isKbMouseScheme: () => state.effective === 'kbmouse',
    isGamepadScheme: () => state.effective === 'gamepad',
    shortLabel: (lang = 'zh') => controlSchemeShortLabelSlimshi(state.effective, lang),
    optionLabel: (scheme, lang = 'zh') => controlSchemeMetaSlimshi(scheme, lang).label,
    optionShort: (scheme, lang = 'zh') => controlSchemeMetaSlimshi(scheme, lang).short,
    guideRows: (lang = 'zh', scheme = null) => controlGuideRowsSlimshi(lang, scheme || state.effective),
    tokenLabel: (token, lang = 'zh', scheme = null) => controlTokenLabelSlimshi(token, lang, scheme || state.effective)
  };
}
