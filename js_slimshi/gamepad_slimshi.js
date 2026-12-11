/* Native Gamepad driver (Xbox / DualSense Standard mapping) + dual-motor haptics.
   Zero per-frame object allocations: poll navigator.getGamepads() into reused buffers,
   map analog sticks / triggers onto the existing createInput() surface so all 5 methods
   plus raid keep working without any mode-file edits. */

import { bus, clamp } from './core_slimshi.js';

const DZ = 0.16;
const RT_DOWN = 0.22;
const LT_DOWN = 0.30;
const STICK_KEY = 0.42;
const RUMBLE_GAP_MS = 90;
const LOOK_YAW = 1.92;
const LOOK_PITCH = 1.48;
const BTN_N = 16;
const AXIS_N = 4;

const _lxly = [0, 0];
const _rxry = [0, 0];
const _axis = [0, 0, 0, 0];
const _btnVal = new Float64Array(BTN_N);
const _btnHeld = new Uint8Array(BTN_N);
const _btnPrev = new Uint8Array(BTN_N);
const _virtOn = new Uint8Array(24);

const SYNTH_BTNS = new Array(BTN_N);
for (let i = 0; i < BTN_N; i++) SYNTH_BTNS[i] = { value: 0, pressed: false };
const SYNTH_AXES = [0, 0, 0, 0];
const synthPad = {
  id: 'FidaSynthPad',
  connected: true,
  mapping: 'standard',
  axes: SYNTH_AXES,
  buttons: SYNTH_BTNS,
  vibrationActuator: null
};

const VIRT_CODES = [
  'KeyA', 'KeyD', 'KeyW', 'KeyS',
  'KeyF', 'KeyQ', 'KeyE', 'KeyB', 'KeyV',
  'KeyR', 'KeyT', 'KeyC', 'Space'
];
const CODE_I = Object.create(null);
for (let i = 0; i < VIRT_CODES.length; i++) CODE_I[VIRT_CODES[i]] = i;

const diag = {
  connected: false,
  active: false,
  id: '',
  mapping: '',
  scheme: 'auto',
  axes: _axis,
  buttons: _btnVal,
  rt: 0,
  lt: 0,
  rumble: { lastAt: 0, strong: 0, weak: 0, duration: 0 },
  gpLeft: false,
  gpRight: false
};

let gameRef = null;
let inputRef = null;
let uiRef = null;
let installed = false;
let useSynth = false;
let padPresent = false;
let padId = '';
let gpLeftHeld = false;
let gpRightHeld = false;
let gpOwnsLeft = false;
let gpOwnsRight = false;
let lastRumbleAt = -999;
let rumbleStrong = 0;
let rumbleWeak = 0;
let rumbleDur = 0;
let pulseWeak = 0;
let pulseDur = 0;
let pulseDue = 0;
let payingPrev = 0;
let lastLiveAt = -9;
let hiddenSkip = false;

function nowMs() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function radialDeadzone(x, y, dz, out) {
  const m = Math.hypot(x, y);
  if (!(m > dz)) {
    out[0] = 0;
    out[1] = 0;
    return out;
  }
  const s = (m - dz) / (1 - dz);
  out[0] = (x / m) * s;
  out[1] = (y / m) * s;
  return out;
}

function btnValue(pad, i) {
  const b = pad && pad.buttons && pad.buttons[i];
  if (!b) return 0;
  if (typeof b === 'number') return b;
  const v = b.value;
  if (v > 0) return v;
  return b.pressed ? 1 : 0;
}

function pickPad() {
  if (useSynth) return synthPad;
  let list = null;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      list = navigator.getGamepads();
    }
  } catch (_) {
    list = null;
  }
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p && p.connected !== false) return p;
  }
  return null;
}

function copyPad(pad) {
  const axes = pad.axes;
  _axis[0] = axes && axes.length > 0 ? (+axes[0] || 0) : 0;
  _axis[1] = axes && axes.length > 1 ? (+axes[1] || 0) : 0;
  _axis[2] = axes && axes.length > 2 ? (+axes[2] || 0) : 0;
  _axis[3] = axes && axes.length > 3 ? (+axes[3] || 0) : 0;
  const n = pad.buttons ? Math.min(BTN_N, pad.buttons.length) : 0;
  for (let i = 0; i < BTN_N; i++) {
    _btnPrev[i] = _btnHeld[i];
    const v = i < n ? clamp(btnValue(pad, i), 0, 1) : 0;
    _btnVal[i] = v;
    _btnHeld[i] = v > 0.5 ? 1 : 0;
  }
  padId = pad.id ? String(pad.id) : '';
  diag.id = padId;
  diag.mapping = pad.mapping ? String(pad.mapping) : '';
  diag.rt = _btnVal[7];
  diag.lt = _btnVal[6];
}

function edgeOn(i) {
  return _btnHeld[i] === 1 && _btnPrev[i] === 0;
}

function setVirtKey(input, code, on) {
  const idx = CODE_I[code];
  if (idx == null) return;
  if (on) {
    if (!_virtOn[idx]) {
      if (!input.keys.has(code)) input.keyPressed.add(code);
      input.keys.add(code);
      _virtOn[idx] = 1;
    }
  } else if (_virtOn[idx]) {
    input.keys.delete(code);
    _virtOn[idx] = 0;
  }
}

function clearVirtKeys(input) {
  for (let i = 0; i < VIRT_CODES.length; i++) {
    if (_virtOn[i]) {
      input.keys.delete(VIRT_CODES[i]);
      _virtOn[i] = 0;
    }
  }
}

function dispatchKey(code, key) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: key || code,
      code,
      bubbles: true,
      cancelable: true
    }));
  } catch (_) { /* ignore */ }
}

function clickModalPrimary() {
  if (typeof document === 'undefined') return false;
  const modal = document.querySelector('#ui .modal');
  if (!modal) return false;
  const btns = modal.querySelectorAll('button.btn');
  for (let i = 0; i < btns.length; i++) {
    const b = btns[i];
    if (!b || b.classList.contains('x') || b.classList.contains('ghost-ink')) continue;
    const cs = getComputedStyle(b);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    b.click();
    return true;
  }
  return false;
}

function uiBlocking(ui, game) {
  if (ui && ui.modalOpen) return true;
  if (game && (game.paused || game.uiBlock)) return true;
  if (ui && ui.screen) return true;
  if (typeof document === 'undefined') return false;
  const hud = document.getElementById('hud');
  if (hud && (hud.classList.contains('modal-open') || hud.classList.contains('cooking') || hud.classList.contains('revealing'))) return true;
  return false;
}

function isPlaying(ui, game) {
  if (!game || game.state !== 'play') return false;
  if (uiBlocking(ui, game)) return false;
  if (game.photo) return false;
  return true;
}

function notePad(game) {
  lastLiveAt = nowMs() * 0.001;
  const cm = game && game.controlMode;
  if (cm && typeof cm.noteGamepadActivity === 'function') cm.noteGamepadActivity();
}

function queuePulse(weak, dur) {
  pulseWeak = clamp(weak, 0.35, 1);
  pulseDur = dur;
  pulseDue = 1;
}

function rumbleFromPad(pad, strong, weak, duration) {
  if (typeof document !== 'undefined' && document.hidden) return false;
  const t = nowMs();
  if (t - lastRumbleAt < RUMBLE_GAP_MS) return false;
  lastRumbleAt = t;
  rumbleStrong = clamp(strong, 0, 1);
  rumbleWeak = clamp(weak, 0, 1);
  rumbleDur = duration;
  diag.rumble.lastAt = t;
  diag.rumble.strong = rumbleStrong;
  diag.rumble.weak = rumbleWeak;
  diag.rumble.duration = duration;
  try {
    const act = pad && pad.vibrationActuator;
    if (act && typeof act.playEffect === 'function') {
      act.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        strongMagnitude: rumbleStrong,
        weakMagnitude: rumbleWeak
      });
      return true;
    }
  } catch (_) { /* ignore */ }
  try {
    const list = pad && pad.hapticActuators;
    if (list && list.length) {
      const a0 = list[0];
      if (a0 && typeof a0.pulse === 'function') a0.pulse(Math.max(rumbleStrong, rumbleWeak), duration);
      return true;
    }
  } catch (_) { /* ignore */ }
  return false;
}

function applyHaptics(pad, game, active) {
  if (!active || !pad) return;
  if (typeof document !== 'undefined' && document.hidden) {
    hiddenSkip = true;
    return;
  }
  hiddenSkip = false;
  const m = game && game.mode;
  const f = m && m.fight;
  const tension = f && Number.isFinite(f.tension)
    ? f.tension
    : (m && Number.isFinite(m.tension) ? m.tension : 0);
  const lineKg = f && Number.isFinite(f.lineKg) ? Math.max(0.15, f.lineKg) : 1;
  const load = clamp(tension / lineKg, 0, 1.35);
  const paying = !!(f && f.paying);
  if (paying && !payingPrev) queuePulse(0.72, 86);
  payingPrev = paying ? 1 : 0;

  let strong = 0;
  if (load > 0.48) {
    const over = (load - 0.48) / 0.52;
    strong = over * over;
    if (paying) strong = Math.min(1, strong + 0.38);
  } else if (paying) {
    strong = 0.28;
  }

  let weak = 0;
  let dur = 110;
  if (pulseDue) {
    weak = pulseWeak;
    dur = pulseDur;
    pulseDue = 0;
    strong = Math.max(strong, 0.18);
  }
  if (strong > 0.02 || weak > 0.02) rumbleFromPad(pad, strong, weak, dur);
}

function applyLook(game, rx, ry, dt) {
  if (!game || !(Math.abs(rx) > 0.001 || Math.abs(ry) > 0.001)) return;
  const sens = game.lookSens ? game.lookSens() : 1.15;
  const yaw = (Number.isFinite(game.camYaw) ? game.camYaw : 0) - rx * LOOK_YAW * sens * dt;
  game.camYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const pitch = (Number.isFinite(game.camPitch) ? game.camPitch : 0) - ry * LOOK_PITCH * sens * dt;
  game.camPitch = clamp(pitch, -1.08, 0.98);
}

function retargetCtrlmodeCopy() {
  if (typeof document === 'undefined') return;
  const cards = document.querySelectorAll('.ctrlmode-card');
  for (let i = 0; i < cards.length; i++) {
    const k = cards[i].querySelector('.k');
    const s = cards[i].querySelector('.s');
    if (!k || !s) continue;
    const t = k.textContent || '';
    if (t.indexOf('手柄') !== -1 || t.indexOf('Gamepad') !== -1) {
      const zh = t.indexOf('手柄') !== -1 || t.indexOf('游戏') !== -1;
      const want = zh
        ? 'Xbox / DualSense 模拟扳机蓄力收线，双马达跟线震动。'
        : 'Xbox / DualSense analog triggers with dual-motor line rumble.';
      if (s.textContent !== want) s.textContent = want;
    }
  }
}

function installCtrlmodeObserver() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  const root = document.getElementById('ui') || document.body;
  if (!root) return;
  let inObserver = false;
  const mo = new MutationObserver(() => {
    if (inObserver) return;
    inObserver = true;
    try {
      if (document.querySelector('.ctrlmode-card')) retargetCtrlmodeCopy();
    } finally {
      inObserver = false;
    }
  });
  mo.observe(root, { childList: true, subtree: true });
}

export function injectGamepadSnapshotSlimshi(snap) {
  useSynth = true;
  padPresent = true;
  for (let i = 0; i < AXIS_N; i++) SYNTH_AXES[i] = 0;
  for (let i = 0; i < BTN_N; i++) {
    SYNTH_BTNS[i].value = 0;
    SYNTH_BTNS[i].pressed = false;
  }
  if (!snap) return synthPad;
  const ax = snap.axes;
  if (ax) {
    if (typeof ax.length === 'number') {
      for (let i = 0; i < AXIS_N && i < ax.length; i++) SYNTH_AXES[i] = +ax[i] || 0;
    } else {
      if (ax[0] != null) SYNTH_AXES[0] = +ax[0] || 0;
      if (ax[1] != null) SYNTH_AXES[1] = +ax[1] || 0;
      if (ax[2] != null) SYNTH_AXES[2] = +ax[2] || 0;
      if (ax[3] != null) SYNTH_AXES[3] = +ax[3] || 0;
    }
  }
  const bt = snap.buttons;
  if (bt) {
    if (typeof bt.length === 'number') {
      for (let i = 0; i < BTN_N && i < bt.length; i++) {
        const b = bt[i];
        const v = typeof b === 'number' ? b : (b && (b.value != null ? b.value : (b.pressed ? 1 : 0)));
        SYNTH_BTNS[i].value = clamp(+v || 0, 0, 1);
        SYNTH_BTNS[i].pressed = SYNTH_BTNS[i].value > 0.5;
      }
    } else {
      for (let i = 0; i < BTN_N; i++) {
        if (bt[i] == null) continue;
        const b = bt[i];
        const v = typeof b === 'number' ? b : (b && (b.value != null ? b.value : (b.pressed ? 1 : 0)));
        SYNTH_BTNS[i].value = clamp(+v || 0, 0, 1);
        SYNTH_BTNS[i].pressed = SYNTH_BTNS[i].value > 0.5;
      }
    }
  }
  return synthPad;
}

export function clearGamepadSnapshotSlimshi() {
  useSynth = false;
  for (let i = 0; i < AXIS_N; i++) SYNTH_AXES[i] = 0;
  for (let i = 0; i < BTN_N; i++) {
    SYNTH_BTNS[i].value = 0;
    SYNTH_BTNS[i].pressed = false;
  }
}

export function updateGamepadSlimshi(dt) {
  const game = gameRef;
  const input = inputRef;
  const ui = uiRef;
  if (!input) return diag;
  input.clicked = false;
  const pad = pickPad();
  padPresent = !!pad;
  diag.connected = padPresent;
  diag.scheme = (game && game.effectiveControlSchemeSlimshi) || (game && game.controlMode && game.controlMode.effectiveScheme && game.controlMode.effectiveScheme()) || 'auto';

  if (!pad) {
    if (gpOwnsLeft && input.down) {
      input.down = false;
      input.released = true;
      input.clicked = true;
    }
    if (gpOwnsRight && input.right) {
      input.right = false;
      input.rightDown = false;
      input.rightReleased = true;
    }
    gpLeftHeld = gpRightHeld = gpOwnsLeft = gpOwnsRight = false;
    clearVirtKeys(input);
    input.gpActive = false;
    diag.active = false;
    return diag;
  }

  copyPad(pad);
  radialDeadzone(_axis[0], _axis[1], DZ, _lxly);
  radialDeadzone(_axis[2], _axis[3], DZ, _rxry);
  const lx = _lxly[0], ly = _lxly[1], rx = _rxry[0], ry = _rxry[1];
  const rt = _btnVal[7];
  const lt = _btnVal[6];
  const live = Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0.02
    || rt > 0.08 || lt > 0.08
    || _btnHeld[0] || _btnHeld[1] || _btnHeld[2] || _btnHeld[3]
    || _btnHeld[4] || _btnHeld[5]
    || _btnHeld[12] || _btnHeld[13] || _btnHeld[14] || _btnHeld[15];
  if (live) notePad(game);
  input.gpActive = !!live;
  diag.active = !!live;

  const scheme = diag.scheme;
  const wantPad = scheme === 'gamepad' || live;
  if (!wantPad) {
    if (gpOwnsLeft && input.down) {
      input.down = false;
      input.released = true;
    }
    if (gpOwnsRight && input.right) {
      input.right = false;
      input.rightDown = false;
      input.rightReleased = true;
    }
    gpLeftHeld = gpRightHeld = gpOwnsLeft = gpOwnsRight = false;
    clearVirtKeys(input);
    return diag;
  }

  const blocked = uiBlocking(ui, game);
  const playing = isPlaying(ui, game);
  const fighting = !!(playing && game.mode && game.mode.state === 'fight');
  const step = Number.isFinite(dt) ? clamp(dt, 0.004, 0.05) : 0.016;

  if (playing) {
    if (Math.abs(lx) + Math.abs(ly) > 0.001) {
      input.nx = clamp(lx, -1, 1);
      input.ny = clamp(-ly * 0.52 - 0.02, -0.52, 0.20);
    }
    applyLook(game, rx, ry, step);
    setVirtKey(input, 'KeyW', ly < -STICK_KEY);
    setVirtKey(input, 'KeyS', ly > STICK_KEY);
    setVirtKey(input, 'KeyA', fighting && lx < -STICK_KEY);
    setVirtKey(input, 'KeyD', fighting && lx > STICK_KEY);

    const wantLeft = rt > RT_DOWN;
    if (wantLeft && !gpLeftHeld) {
      gpLeftHeld = true;
      if (!input.down) {
        input.down = true;
        input.pressed = true;
        input.clicked = true;
        input.downTime = nowMs();
        gpOwnsLeft = true;
      } else {
        gpOwnsLeft = false;
      }
    } else if (!wantLeft && gpLeftHeld) {
      gpLeftHeld = false;
      if (gpOwnsLeft && input.down) {
        input.down = false;
        input.released = true;
        input.clicked = true;
      }
      gpOwnsLeft = false;
    }

    const wantRight = lt > LT_DOWN;
    if (wantRight && !gpRightHeld) {
      gpRightHeld = true;
      if (!input.right) {
        input.right = true;
        input.rightDown = true;
        input.rightPressed = true;
        gpOwnsRight = true;
      } else {
        gpOwnsRight = false;
        input.rightDown = true;
      }
    } else if (!wantRight && gpRightHeld) {
      gpRightHeld = false;
      if (gpOwnsRight && input.right) {
        input.right = false;
        input.rightDown = false;
        input.rightReleased = true;
      }
      gpOwnsRight = false;
    } else if (wantRight) {
      input.rightDown = true;
    }

    if (edgeOn(0)) {
      input.keyPressed.add('Space');
      input.keys.add('Space');
      _virtOn[CODE_I.Space] = 1;
    } else if (!_btnHeld[0] && _virtOn[CODE_I.Space]) {
      input.keys.delete('Space');
      _virtOn[CODE_I.Space] = 0;
    }

    setVirtKey(input, 'KeyF', !!_btnHeld[1]);
    if (edgeOn(4)) setVirtKey(input, 'KeyQ', true);
    else if (!_btnHeld[4]) setVirtKey(input, 'KeyQ', false);
    if (edgeOn(5)) setVirtKey(input, 'KeyE', true);
    else if (!_btnHeld[5]) setVirtKey(input, 'KeyE', false);
    if (edgeOn(12)) input.wheel -= 1;
    if (edgeOn(13)) input.wheel += 1;
    if (edgeOn(14)) input.keyPressed.add('KeyB');
    if (edgeOn(15)) input.keyPressed.add('KeyV');
    if (edgeOn(2)) {
      input.keyPressed.add('KeyR');
      if (game) game.injectR = true;
    }
    if (edgeOn(3)) {
      if (game && game.modeId === 'ice') {
        input.keyPressed.add('KeyT');
        game.injectT = true;
      } else {
        input.keyPressed.add('KeyC');
        if (game && game.mode && game.modeId === 'lure') game.mode.lureCam = !game.mode.lureCam;
        else dispatchKey('KeyC', 'c');
      }
    }
  } else {
    if (gpOwnsLeft && input.down) {
      input.down = false;
      input.released = true;
    }
    if (gpOwnsRight && input.right) {
      input.right = false;
      input.rightDown = false;
      input.rightReleased = true;
    }
    gpLeftHeld = gpRightHeld = gpOwnsLeft = gpOwnsRight = false;
    clearVirtKeys(input);
    if (blocked) {
      if (edgeOn(0)) clickModalPrimary();
      if (edgeOn(1)) dispatchKey('Escape', 'Escape');
    } else if (edgeOn(1)) {
      dispatchKey('Escape', 'Escape');
    }
  }

  if (live) applyHaptics(pad, game, true);
  return diag;
}

export function installGamepadSlimshi({ game, input, ui, bus: busArg } = {}) {
  gameRef = game || null;
  inputRef = input || null;
  uiRef = ui || null;
  const b = busArg || bus;
  if (inputRef && inputRef.rightDown == null) inputRef.rightDown = !!inputRef.right;
  if (inputRef && inputRef.clicked == null) inputRef.clicked = false;
  if (inputRef) inputRef.gpActive = false;

  if (!installed) {
    installed = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', (ev) => {
        padPresent = true;
        if (ev && ev.gamepad && ev.gamepad.id) padId = String(ev.gamepad.id);
        if (gameRef && gameRef.controlMode && typeof gameRef.controlMode.markGamepadPresent === 'function') {
          gameRef.controlMode.markGamepadPresent(true);
        }
      }, { passive: true });
      window.addEventListener('gamepaddisconnected', () => {
        padPresent = false;
        if (gameRef && gameRef.controlMode && typeof gameRef.controlMode.markGamepadPresent === 'function') {
          gameRef.controlMode.markGamepadPresent(false);
        }
      }, { passive: true });
    }
    const pulse = () => queuePulse(0.88, 70 + ((nowMs() | 0) % 41));
    if (b && typeof b.on === 'function') {
      b.on('hooked', pulse);
      b.on('bite', pulse);
      b.on('landed', pulse);
      b.on('signal', (type) => { if (type === 'bite') pulse(); });
    }
    installCtrlmodeObserver();
  }

  const api = {
    connected: () => padPresent || useSynth,
    active: () => !!diag.active,
    state: diag,
    inject: injectGamepadSnapshotSlimshi,
    clear: clearGamepadSnapshotSlimshi,
    update: updateGamepadSlimshi,
    lastLiveAt: () => lastLiveAt,
    rumble: diag.rumble
  };
  if (typeof window !== 'undefined') {
    window.__fida = window.__fida || {};
    window.__fida.gamepad = api;
  }
  return api;
}

export function getGamepadDiagSlimshi() {
  return diag;
}
