/* Sound, all synthesised with Web Audio: no files to load, nothing to license.
   Ambience per spot, plus the physical sounds that answer what the player does.
   - Line cutting water ('cut') uses a 2-layer continuous fluid-dynamics model:
     (1) Low-Q (0.65-1.2) velocity-following broadband pink/velvet boundary-layer whoosh
         gliding smoothly from 240 Hz to 980 Hz (tc = 0.07 s) — full-bodied "呼——呼——"
         with zero bubbling, zero random grain chopping, and zero high-Q resonant warble;
     (2) High-tension fast-sweep silky filament air-shear ("咻——") tailored per line
         material (nylon monofilament, fluorocarbon, 8-carrier PE braid, coated fly line).
   - Drag ratchets, rod-cast air-compression whoosh, and 3-layer water splashes/plops/boils
     are physically synthesised with full Number.isFinite AudioParam guards throughout. */

import { clamp, rand, bus } from './core_slimshi.js';
import { TEXTURES } from './audiotex_slimshi.js';

let ctx = null, master = null, amb = null, sfxBus = null, fightBus = null, duck = null, tensionBus = null, rev = null;
let enabled = true, volume = 0.7;
const loops = {};
let noiseBuf = null;
const tex = {};
let texWorker = null;
const texWorkerRequested = new Set();

const LOOP_TEX = new Set([
  'reel', 'dragLoop', 'dragLoopH', 'rip', 'ripMono', 'ripFluoro', 'ripFly',
  'wash', 'fizz', 'meniscusZip', 'sicBraid', 'groan', 'aerator'
]);

const fin = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const finClamp = (v, lo, hi, fb = lo) => clamp(Number.isFinite(v) ? v : fb, lo, hi);
const posGain = (v, floor = 0.0001) => Math.max(floor, Number.isFinite(v) ? v : floor);

/* SW v29 diagnostic counters — QA reads sfx._diagSlimshi without touching live AudioNodes. */
const liveNodeSetSlimshi = new Set();
const diagSlimshi = {
  lastSplashHz: 0,
  lastSplashPan: 0,
  activeFightGain: 0,
  liveLoopNodes: 0,
  navTicks: 0
};
function syncLiveCountSlimshi() {
  diagSlimshi.liveLoopNodes = liveNodeSetSlimshi.size;
}
function trackLiveSlimshi(node) {
  if (!node) return node;
  liveNodeSetSlimshi.add(node);
  syncLiveCountSlimshi();
  return node;
}
function untrackLiveSlimshi(node) {
  if (!node) return;
  liveNodeSetSlimshi.delete(node);
  syncLiveCountSlimshi();
}
function makePannerSlimshi(panVal) {
  const pan = finClamp(panVal, -0.75, 0.75, 0);
  if (ctx && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    return p;
  }
  return ctx ? ctx.createGain() : null;
}
/* Deterministic Helmholtz-style fundamental from lure/float/jig mass in grams.
   Ultralight <= 2g: 850–1150 Hz; medium 3–18g: 360–520 Hz; heavy >= 20g: 165–250 Hz. */
function entryHzFromWeightGSlimshi(weightG) {
  const g = finClamp(weightG, 0.05, 400, 8);
  if (g <= 2) return 1150 - clamp((g - 0.05) / 1.95, 0, 1) * 300;
  if (g < 3) return 850 - ((g - 2) / 1) * (850 - 520);
  if (g <= 18) return 520 - ((g - 3) / 15) * 160;
  if (g < 20) return 360 - ((g - 18) / 2) * (360 - 250);
  return 250 - clamp((g - 20) / 60, 0, 1) * 85;
}
function entryBandFromWeightGSlimshi(weightG) {
  const g = finClamp(weightG, 0.05, 400, 8);
  if (g <= 2) return 'fly';
  if (g < 20) return 'lure';
  return 'jig';
}

function safeTarget(param, val, t, tc = 0.07, fb = 0) {
  if (!param) return;
  param.setTargetAtTime(fin(val, fb), Math.max(0, fin(t, 0)), Math.max(0.005, fin(tc, 0.07)));
}

/* Seamless circular pink + velvet turbulence buffer (zero DC offset, zero loop seam click) */
function noise(seconds = 3) {
  if (noiseBuf) return noiseBuf;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  noiseBuf = ctx.createBuffer(1, len, sr);
  const d = noiseBuf.getChannelData(0);
  const w = new Float32Array(len);
  for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
  // Circularly wrapped Paul-Kellet pink filter + smooth velvet air-shear micro-impulses
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < len; i++) {
      const wi = w[i];
      b0 = 0.99886 * b0 + wi * 0.0555179;
      b1 = 0.99332 * b1 + wi * 0.0750759;
      b2 = 0.96900 * b2 + wi * 0.1538520;
      b3 = 0.86650 * b3 + wi * 0.3104856;
      b4 = 0.55000 * b4 + wi * 0.5329522;
      b5 = -0.7616 * b5 - wi * 0.0168980;
      const p = b0 + b1 + b2 + b3 + b4 + b5 + b6 + wi * 0.5362;
      b6 = wi * 0.115926;
      if (pass === 1) d[i] = p * 0.14 + wi * 0.14;
    }
  }
  let mean = 0;
  for (let i = 0; i < len; i++) mean += d[i];
  mean /= len;
  for (let i = 0; i < len; i++) d[i] -= mean;
  return noiseBuf;
}

/* Looping noise source starting at a random phase offset over the full seamless buffer */
function noiseSrc() {
  const s = ctx.createBufferSource();
  s.buffer = noise();
  s.loop = true;
  const start = s.start.bind(s), off = Math.random() * s.buffer.duration;
  s.start = (when = 0) => start(Math.max(0, fin(when, 0)), off);
  return s;
}

function isHookOrFightActive() {
  return !!(fight.on || (ctx && (ctx.currentTime - Math.max(lastWhipAt, lastStrikeBusAt)) < 0.95));
}

/* Generated texture as an AudioBuffer, cached on first request.
   Never blocks rAF during an active hook/fight or while off-thread worker synthesis is pending:
   returns seamless pink/velvet `noise()` for looping beds or `null` for one-shot accents. */
function T(name, make = TEXTURES[name]) {
  if (!ctx || !make || document.hidden) return null;
  if (tex[name]) return tex[name];
  if (texWorker) {
    if (!texWorkerRequested.has(name)) {
      texWorkerRequested.add(name);
      try { texWorker.postMessage({ name, sr: ctx.sampleRate }); } catch (_) {}
    }
    return LOOP_TEX.has(name) ? noise() : null;
  }
  if (isHookOrFightActive()) {
    return LOOP_TEX.has(name) ? noise() : null;
  }
  const x = make(ctx.sampleRate);
  const b = ctx.createBuffer(1, x.length, ctx.sampleRate);
  b.getChannelData(0).set(x);
  tex[name] = b;
  return b;
}

/* Studio-grade natural open-waterside acoustic reverb (0.86 s stereo):
   - Stereo-decorrelated early-reflection tap cluster (11 ms, 19 ms, 31 ms, 47 ms + 67 ms shore bounce)
     modeling wooden dock/gunwale, specular water plane, and opposite reed/stone bank;
   - Progressive humid-air one-pole lowpass absorption sweeping fc 4800 Hz -> 950 Hz along the tail;
   - Clean 140 Hz highpass + DC removal so clicks, chimes, pawls, and splashes sit in silk-smooth open air. */
function room() {
  if (rev || !ctx) return rev;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.86);
  const ir = ctx.createBuffer(2, len, sr);
  const earlyTaps = [
    [[0.0108, 0.54, 3650], [0.0193, -0.43, 3200], [0.0306, 0.34, 2750], [0.0474, -0.25, 2200], [0.0668, 0.15, 1750]],
    [[0.0114, -0.52, 3550], [0.0186, 0.44, 3280], [0.0315, -0.33, 2680], [0.0465, 0.26, 2260], [0.0684, -0.14, 1700]]
  ];
  const tau = Math.PI * 2;
  const hpA = Math.exp(-tau * 140 / sr);

  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let seed = (c === 0 ? 0x51F2A91D : 0x7C3E8B47) >>> 0;
    const rnd = () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    };

    // 1. Progressive humid-air diffuse lakeside tail (fc sweeping 4800 Hz -> 950 Hz)
    let lpState = 0, pink0 = 0, pink1 = 0, aLP = 0.5, tailEnv = 0;
    const buildSamples = Math.max(8, Math.floor(sr * 0.012));
    for (let i = 0; i < len; i++) {
      if ((i & 31) === 0) {
        const v1 = 1 - i / len;
        const onset = i < buildSamples ? (0.5 - 0.5 * Math.cos(Math.PI * i / buildSamples)) : 1;
        tailEnv = onset * v1 * v1 * v1 * 0.44;
        const fc = 950 + 3850 * v1 * Math.sqrt(v1);
        aLP = Math.exp(-tau * fc / sr);
      }
      const w = rnd();
      pink0 = 0.92 * pink0 + w * 0.24;
      pink1 = 0.64 * pink1 + w * 0.36;
      const airExc = pink0 + pink1 + w * 0.28;
      lpState = (1 - aLP) * (airExc * tailEnv) + aLP * lpState;
      d[i] = lpState;
    }

    // 2. Stereo-decorrelated wood/water early-reflection tap cluster (11, 19, 31, 47, 67 ms)
    const tapSpan = Math.max(8, Math.floor(sr * 0.0018));
    for (const [tSec, amp, tapFc] of earlyTaps[c]) {
      const i0 = Math.floor(tSec * sr);
      const aTap = Math.exp(-tau * tapFc / sr);
      let yTap = 0;
      for (let k = 0; k < tapSpan && i0 + k < len; k++) {
        const win = 0.5 - 0.5 * Math.cos(tau * k / tapSpan);
        const exc = (k === (tapSpan >> 1) ? 0.68 : 0) + rnd() * 0.52;
        yTap = (1 - aTap) * (exc * win * amp) + aTap * yTap;
        d[i0 + k] += yTap;
      }
    }

    // 3. Clean 140 Hz one-pole highpass + DC removal + gentle tail taper
    let yHP = 0, px = 0, mean = 0;
    for (let i = 0; i < len; i++) {
      const xi = d[i];
      yHP = hpA * (yHP + xi - px);
      px = xi;
      d[i] = yHP;
      mean += yHP;
    }
    mean /= len;
    const fadeN = Math.min(len, Math.floor(sr * 0.04));
    let peak = 0;
    for (let i = 0; i < len; i++) {
      d[i] -= mean;
      if (len - 1 - i < fadeN) d[i] *= (len - 1 - i) / fadeN;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    if (peak > 1e-5) {
      const norm = 0.68 / peak;
      for (let i = 0; i < len; i++) d[i] *= norm;
    }
  }
  rev = ctx.createConvolver(); rev.buffer = ir;
  const g = ctx.createGain(); g.gain.value = 0.48; rev.connect(g); g.connect(master);
  return rev;
}

export function initAudio() {
  if (document.hidden) return;
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  document.addEventListener('visibilitychange', () => {
    const change = document.hidden ? ctx.suspend() : ctx.resume();
    change.catch(() => {});
  });
  master = ctx.createGain();
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(enabled ? finClamp(volume, 0, 1.5, 0.7) : 0, ctx.currentTime + 0.05);

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 12;
  comp.ratio.value = 3.2;
  comp.attack.value = 0.004;
  comp.release.value = 0.18;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35; hp.Q.value = 0.7;
  const hp2 = ctx.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 35; hp2.Q.value = 0.7;
  // Analog mastering warmth: +0.8 dB 220 Hz wood/water body, +0.65 dB 7.5 kHz silky air shelf,
  // and zero-latency soft tanh(1.18x) saturation before the mastering compressor
  const warmBody = ctx.createBiquadFilter();
  warmBody.type = 'peaking'; warmBody.frequency.value = 220; warmBody.Q.value = 0.85; warmBody.gain.value = 0.8;
  const airShelf = ctx.createBiquadFilter();
  airShelf.type = 'highshelf'; airShelf.frequency.value = 7500; airShelf.gain.value = 0.65;
  const analogSat = ctx.createWaveShaper();
  analogSat.oversample = 'none';
  const satCurve = new Float32Array(4097);
  for (let i = 0; i < 4097; i++) {
    const x = (i / 2048) - 1;
    satCurve[i] = Math.tanh(x * 1.18) / 1.14;
  }
  analogSat.curve = satCurve;

  master.connect(hp); hp.connect(hp2);
  hp2.connect(warmBody); warmBody.connect(airShelf); airShelf.connect(analogSat);
  analogSat.connect(comp); comp.connect(ctx.destination);

  amb = ctx.createGain(); amb.gain.value = 0.0; amb.connect(master);
  duck = ctx.createGain(); duck.gain.value = 1; duck.connect(amb);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  fightBus = ctx.createGain(); fightBus.gain.value = 0.9; fightBus.connect(master);
  tensionBus = ctx.createGain(); tensionBus.gain.value = 0; tensionBus.connect(fightBus);
  room();
  noise();

  const order = [
    'meniscusZip', 'dragLoop', 'dragLoopH', 'rip', 'ripFluoro', 'ripMono', 'sicBraid', 'fizz', 'groan', 'splashB', 'splashS',
    'ripFly', 'wash', 'reel',
    'pawl', 'pawl1', 'pawl2', 'pawlH', 'pawlH1', 'pawlH2',
    'boilS', 'boilB', 'wallow', 'creak0', 'creak1', 'creak2',
    'plopS', 'plopB', 'popperCup', 'gillWash',
    'slap_bank', 'slap_deck', 'slap_ice', 'slap_rock', 'lineBreak',
    'bambooRustle', 'bambooRustle2', 'stoneLap', 'stoneLap2', 'hullLap', 'hullLap2',
    'bucket', 'aerator', 'rodCrack', 'rodDragged', 'drops'
  ];
  let w = null;
  try { w = new Worker(new URL('./audiotexworker_slimshi.js', import.meta.url), { type: 'module' }); } catch (_) { w = null; }
  if (w) {
    texWorker = w;
    let cursor = 0, warming = null;
    const warm = () => {
      if (document.hidden || warming || texWorker !== w) return;
      while (cursor < order.length && texWorkerRequested.has(order[cursor])) cursor++;
      if (cursor >= order.length) {
        document.removeEventListener('visibilitychange', warm);
        return;
      }
      warming = order[cursor++];
      texWorkerRequested.add(warming);
      w.postMessage({ name: warming, sr: ctx.sampleRate });
    };
    document.addEventListener('visibilitychange', warm);
    w.onmessage = (e) => {
      const { name, sr, x } = e.data;
      if (!tex[name] && sr === ctx.sampleRate) {
        const b = ctx.createBuffer(1, x.length, sr);
        b.getChannelData(0).set(x);
        tex[name] = b;
      }
      if (name === warming) {
        warming = null;
        warm();
      }
    };
    w.onerror = () => {
      texWorker = null;
      document.removeEventListener('visibilitychange', warm);
    };
    warm();
  } else {
    let i = 0;
    const warm = () => {
      if (document.hidden) {
        document.addEventListener('visibilitychange', warm, { once: true });
        return;
      }
      if (isHookOrFightActive()) { setTimeout(warm, 180); return; }
      while (i < order.length && tex[order[i]]) i++;
      if (i >= order.length) return;
      T(order[i++]);
      setTimeout(warm, 90);
    };
    setTimeout(warm, 220);
  }
}

export function audioCtx() { return ctx ? { ctx, master } : null; }

let tap = null;
export function audioTap(fn) { tap = fn; }

export function setSound(on, vol = volume) {
  enabled = !!on;
  volume = finClamp(vol, 0, 1.5, 0.7);
  if (adMuteDepth > 0) return;
  if (master && ctx) safeTarget(master.gain, enabled ? volume : 0, ctx.currentTime, 0.1);
}

let adMuteDepth = 0;
let adMutePrevEnabled = true;
let adMuteSuspended = false;

export function setAdAudioMute(mute) {
  if (mute) {
    if (adMuteDepth === 0) {
      adMutePrevEnabled = enabled;
      if (typeof killFightLoadSlimshi === 'function') killFightLoadSlimshi(80);
      if (ctx) {
        adMuteSuspended = ctx.state === 'running';
        try { if (adMuteSuspended) ctx.suspend(); } catch (_) { /* closed */ }
      }
      if (master && ctx) safeTarget(master.gain, 0, ctx.currentTime, 0.04);
    }
    adMuteDepth += 1;
    return;
  }
  adMuteDepth = Math.max(0, adMuteDepth - 1);
  if (adMuteDepth > 0) return;
  if (ctx && adMuteSuspended) {
    try { ctx.resume(); } catch (_) { /* closed */ }
  }
  adMuteSuspended = false;
  if (master && ctx) safeTarget(master.gain, (adMutePrevEnabled && enabled) ? volume : 0, ctx.currentTime, 0.08);
}

/* Play a cached texture AudioBuffer once with full AudioParam guards */
function play(buf, { gain = 0.5, pan = null, bus = null, rate = 1, at = 0, offset = 0, send = 0 } = {}) {
  if (!ctx || !buf) return null;
  const t = ctx.currentTime + Math.max(0, fin(at, 0));
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = finClamp(rate, 0.2, 4, 1);
  const g = ctx.createGain();
  g.gain.value = Math.max(0, fin(gain, 0.5));
  s.connect(g);
  let out = g;
  if (pan != null && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = finClamp(pan, -1, 1, 0);
    g.connect(p);
    out = p;
  }
  out.connect(bus || sfxBus);
  let sg = null;
  const sendVal = fin(send, 0);
  if (sendVal > 0) {
    const r = room();
    if (r) { sg = ctx.createGain(); sg.gain.value = sendVal; out.connect(sg); sg.connect(r); }
  }
  s.onended = () => {
    try { s.disconnect(); g.disconnect(); if (out !== g) out.disconnect(); if (sg) sg.disconnect(); } catch (_) {}
  };
  const safeOff = finClamp(offset, 0, Math.max(0, buf.duration - 0.01), 0);
  s.start(t, safeOff);
  return s;
}

/* 3D camera-relative stereo azimuth helper (-0.94..+0.94) from world (wx, wz) coordinates */
let ambListenerYaw = 0;
export function panFromWorld(game, wx, wz) {
  let x = wx, z = wz;
  if (wx && typeof wx === 'object') {
    z = wx.z;
    x = wx.x;
  }
  const camPos = game && game.camera && game.camera.position;
  const cx = camPos ? fin(camPos.x, 0) : 0;
  const cz = camPos ? fin(camPos.z, 0) : 0;
  const yaw = game ? fin(game.camYaw, 0) + fin(game.lookYaw, 0) : ambListenerYaw;
  ambListenerYaw = yaw;
  const dx = fin(x, cx) - cx;
  const dz = fin(z, cz) - cz;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return 0;
  const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return finClamp((right / Math.max(0.65, dist)) * 1.08, -0.94, 0.94, 0);
}

function worldAzimuthPan(worldBearingRad, spread = 0.86) {
  return finClamp(Math.sin(worldBearingRad - ambListenerYaw) * spread, -0.92, 0.92, 0);
}

/* ---------- ambience ---------- */

function stopLoops() {
  for (const k of Object.keys(loops)) {
    const l = loops[k];
    try { l.stop(); } catch (_) {}
    delete loops[k];
  }
}

function loopNoise(name, { type = 'bandpass', freq = 600, q = 0.7, gain = 0.1, lfo = 0.2, lfoDepth = 0.5, lp = 0, panDrift = 0 }) {
  const src = noiseSrc();
  const f = ctx.createBiquadFilter();
  f.type = type;
  const baseF = finClamp(freq, 30, 14000, 600);
  f.frequency.value = baseF;
  f.Q.value = finClamp(q, 0.1, 12, 0.7);
  const ceil = lp > 0 ? ctx.createBiquadFilter() : null;
  if (ceil) { ceil.type = 'lowpass'; ceil.frequency.value = finClamp(lp, 120, 14000, 3200); ceil.Q.value = 0.5; }
  const g = ctx.createGain();
  const baseG = Math.max(0, fin(gain, 0.1));
  g.gain.value = baseG * 0.72;

  // Dual incommensurate LFOs modulate BOTH filter cutoff and gain together so gusts brighten
  // naturally as they swell and sink into serene silence between breaths (zero flat static floor!)
  const l1 = ctx.createOscillator();
  const r1 = finClamp(lfo, 0.02, 8, 0.15);
  l1.frequency.value = r1;
  const lg1 = ctx.createGain();
  const depth = finClamp(lfoDepth, 0, 0.95, 0.5);
  lg1.gain.value = baseG * depth * 0.58;
  const lf1 = ctx.createGain();
  lf1.gain.value = baseF * depth * 0.34;

  const l2 = ctx.createOscillator();
  l2.frequency.value = finClamp(r1 * 1.618, 0.03, 11, 0.24);
  const lg2 = ctx.createGain();
  lg2.gain.value = baseG * depth * 0.32;

  l1.connect(lg1); lg1.connect(g.gain);
  l1.connect(lf1); lf1.connect(f.frequency);
  l2.connect(lg2); lg2.connect(g.gain);

  let pNode = null, lPan = null, lPanG = null;
  if (panDrift > 0 && ctx.createStereoPanner) {
    pNode = ctx.createStereoPanner();
    lPan = ctx.createOscillator();
    lPan.frequency.value = finClamp(r1 * 0.47, 0.02, 1.5, 0.06);
    lPanG = ctx.createGain();
    lPanG.gain.value = finClamp(panDrift, 0, 0.75, 0.35);
    lPan.connect(lPanG); lPanG.connect(pNode.pan);
    lPan.start();
  }

  src.connect(f);
  if (ceil) { f.connect(ceil); ceil.connect(g); } else f.connect(g);
  if (pNode) { g.connect(pNode); pNode.connect(duck); } else g.connect(duck);
  src.start(); l1.start(); l2.start();
  loops[name] = {
    stop() {
      try { src.stop(); l1.stop(); l2.stop(); if (lPan) lPan.stop(); } catch (_) {}
    },
    g, f
  };
}

function scheduler(name, every, fn) {
  const tick = () => {
    if (!loops[name]) return;
    if (!document.hidden) fn();
    loops[name].timer = setTimeout(tick, Math.max(0.2, fin(every(), 4)) * 1000);
  };
  loops[name] = { stop() { clearTimeout(loops[name] && loops[name].timer); } };
  loops[name].timer = setTimeout(tick, Math.max(0.2, fin(every(), 4)) * 1000);
}

/* Mountain-valley birdsong: authentic dual-syrinx harmonic portamento + distant valley reflection
   (models Chinese Hwamei / mountain thrush phrasing, cuckoo two-note drop, or clear valley whistle) */
function chirp() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const pan0 = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.86);
  const distK = rand(0.38, 0.95); // distance perspective (far valley vs lakeside bamboo)
  const species = Math.random();
  const r = room();

  const playSyrinxNote = (t0, fStart, fMid, fEnd, dur, pk, ratio2 = 1.498, pan = pan0, isEcho = false) => {
    const o1 = ctx.createOscillator(); o1.type = 'sine';
    const o2 = ctx.createOscillator(); o2.type = 'sine';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = finClamp(isEcho ? 1900 + distK * 1200 : 2600 + distK * 2800, 900, 7200, 3400);
    const g = ctx.createGain();
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

    const fs = finClamp(fStart, 320, 6200, 2200);
    const fm = finClamp(fMid, 320, 6500, 2600);
    const fe = finClamp(fEnd, 320, 6200, 2000);
    const d = Math.max(0.04, fin(dur, 0.14));

    o1.frequency.setValueAtTime(fs, t0);
    o1.frequency.exponentialRampToValueAtTime(fm, t0 + d * 0.42);
    o1.frequency.exponentialRampToValueAtTime(fe, t0 + d);

    o2.frequency.setValueAtTime(fs * ratio2, t0);
    o2.frequency.exponentialRampToValueAtTime(fm * ratio2, t0 + d * 0.45);
    o2.frequency.exponentialRampToValueAtTime(fe * ratio2, t0 + d);

    const peakG = posGain(pk * distK * (isEcho ? 0.19 : 1), 0.00015);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peakG, t0 + Math.min(0.024, d * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.03);

    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    const out = p || g;
    if (p) { p.pan.value = finClamp(pan, -0.95, 0.95, 0); g.connect(p); }
    out.connect(duck);
    let sg = null;
    if (r) {
      sg = ctx.createGain();
      sg.gain.value = isEcho ? 0.22 : (0.16 * (1.15 - distK * 0.6));
      out.connect(sg); sg.connect(r);
    }
    o1.onended = () => { try { o1.disconnect(); o2.disconnect(); g2.disconnect(); lp.disconnect(); g.disconnect(); if (p) p.disconnect(); if (sg) sg.disconnect(); } catch (_) {} };

    o1.start(t0); o2.start(t0);
    o1.stop(t0 + d + 0.045); o2.stop(t0 + d + 0.045);
  };

  if (species < 0.24) {
    // Distant valley Cuckoo / Dove two-note hollow call ("布——谷——", major third / fourth drop)
    const fTop = rand(620, 740);
    const fBot = fTop * (Math.random() < 0.5 ? 0.794 : 0.75);
    playSyrinxNote(t, fTop * 0.98, fTop, fTop * 0.99, 0.19, 0.026, 2.0, pan0, false);
    playSyrinxNote(t + 0.31, fBot * 1.02, fBot, fBot * 0.97, 0.28, 0.024, 2.0, pan0, false);
    // Distant mountain-wall acoustic reflection
    playSyrinxNote(t + 0.17, fTop * 0.98, fTop, fTop * 0.99, 0.21, 0.026, 2.0, -pan0 * 0.55, true);
    playSyrinxNote(t + 0.49, fBot * 1.02, fBot, fBot * 0.97, 0.30, 0.024, 2.0, -pan0 * 0.55, true);
  } else if (species < 0.64) {
    // Lyrical Hwamei / Blackbird liquid two-tone portamento phrase
    const base = rand(1650, 2650);
    const motif = [[1.0, 1.25, 1.12, 0.16], [1.18, 1.48, 1.32, 0.14], [1.28, 1.05, 0.88, 0.22]];
    let cursor = t;
    for (let i = 0; i < motif.length; i++) {
      const [a, b, c, d] = motif[i];
      const jit = rand(0.96, 1.04);
      playSyrinxNote(cursor, base * a * jit, base * b * jit, base * c * jit, d, 0.028, 1.26, pan0, false);
      if (distK < 0.72) {
        playSyrinxNote(cursor + 0.155, base * a * jit, base * b * jit, base * c * jit, d * 1.08, 0.026, 1.26, -pan0 * 0.45, true);
      }
      cursor += d + rand(0.045, 0.095);
    }
  } else {
    // Crisp bamboo-grove warbler / titmouse call
    const n = 2 + ((Math.random() * 3) | 0);
    const base = rand(2350, 3450);
    for (let i = 0; i < n; i++) {
      const t0 = t + i * rand(0.11, 0.17);
      playSyrinxNote(t0, base * rand(0.92, 1.06), base * rand(1.18, 1.42), base * rand(0.86, 1.02), 0.11, 0.026, 1.335, pan0, false);
    }
  }
}

/* Soft breeze brushing through bamboo & shoreline reed blades with gentle stereo gust travel */
function reedRustle() {
  if (!ctx) return;
  const buf = T(Math.random() < 0.5 ? 'bambooRustle' : 'bambooRustle2');
  if (!buf) return;
  const pan0 = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.84);
  play(buf, {
    gain: rand(0.022, 0.048),
    rate: rand(0.84, 1.16),
    pan: pan0,
    bus: duck,
    send: 0.06
  });
  // Gentle wind-through-reeds sighing air swell traveling slightly across stereo field
  const t = ctx.currentTime;
  const s = noiseSrc();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.85;
  const fBase = rand(680, 1180);
  bp.frequency.setValueAtTime(fBase * 0.82, t);
  bp.frequency.exponentialRampToValueAtTime(fBase * 1.28, t + 0.52);
  bp.frequency.exponentialRampToValueAtTime(fBase * 0.78, t + 1.35);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2650;
  const g = ctx.createGain();
  env(g, t, 0.44, rand(0.008, 0.016), 0.92);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  s.connect(bp); bp.connect(lp); lp.connect(g);
  if (p) {
    p.pan.setValueAtTime(pan0, t);
    p.pan.linearRampToValueAtTime(finClamp(pan0 + rand(-0.28, 0.28), -0.9, 0.9, 0), t + 1.35);
    g.connect(p); p.connect(duck);
  } else {
    g.connect(duck);
  }
  s.onended = () => { try { s.disconnect(); bp.disconnect(); lp.disconnect(); g.disconnect(); if (p) p.disconnect(); } catch (_) {} };
  s.start(t); s.stop(t + 1.45);
}

/* Gentle wavelet lapping stone bank or wooden boat chine */
function shoreLap(isHull = false) {
  if (!ctx) return;
  const key = isHull
    ? (Math.random() < 0.5 ? 'hullLap' : 'hullLap2')
    : (Math.random() < 0.5 ? 'stoneLap' : 'stoneLap2');
  const buf = T(key);
  if (!buf) return;
  const panLap = isHull
    ? (Math.random() < 0.5 ? rand(-0.78, -0.28) : rand(0.28, 0.78))
    : worldAzimuthPan(rand(-2.2, 2.2), 0.74);
  play(buf, {
    gain: isHull ? rand(0.038, 0.078) : rand(0.026, 0.055),
    rate: rand(0.86, 1.14),
    pan: panLap,
    bus: duck,
    send: isHull ? 0.09 : 0.055
  });
}

/* Subtle distant minnow/carp surface dimple or boil in calm waters */
function ambientRise() {
  if (!ctx || fight.on) return;
  const panR = worldAzimuthPan(rand(-1.35, 1.35), 0.85);
  const distK = rand(0.32, 0.78);
  const isBoil = Math.random() < 0.28;
  const buf = T(isBoil ? 'boilS' : 'plopS');
  if (buf) {
    play(buf, {
      gain: (isBoil ? 0.028 : 0.022) * distK,
      rate: isBoil ? rand(0.88, 1.08) : rand(1.12, 1.38),
      pan: panR,
      bus: duck,
      send: 0.16 * (1.2 - distK * 0.5)
    });
  }
}

function croak() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = 2 + ((Math.random() * 4) | 0);
  const pan = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.88);
  const distK = rand(0.45, 0.95);
  const fBase = rand(148, 188);
  const r = room();
  for (let i = 0; i < n; i++) {
    const t0 = t + i * rand(0.125, 0.155);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(fBase * 0.92, t0);
    o.frequency.exponentialRampToValueAtTime(fBase * 1.18, t0 + 0.032);
    o.frequency.exponentialRampToValueAtTime(fBase * 0.88, t0 + 0.092);
    // Dual vocal-sac throat formants + humid night lowpass
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 610 + i * 24; f1.Q.value = 3.2;
    const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 1280; f2.Q.value = 2.4; f2.gain.value = 4.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1750 + distK * 950;
    const g = ctx.createGain();
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const pk = 0.042 * distK * (0.85 + 0.15 * Math.sin(Math.PI * (i + 0.5) / n));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pk, t0 + 0.016);
    g.gain.exponentialRampToValueAtTime(0.0002, t0 + 0.095);
    o.connect(f1); f1.connect(f2); f2.connect(lp); lp.connect(g);
    const out = p || g;
    if (p) { p.pan.value = pan; g.connect(p); }
    out.connect(duck);
    let sg = null;
    if (r) { sg = ctx.createGain(); sg.gain.value = 0.15; out.connect(sg); sg.connect(r); }
    o.onended = () => { try { o.disconnect(); f1.disconnect(); f2.disconnect(); lp.disconnect(); g.disconnect(); if (p) p.disconnect(); if (sg) sg.disconnect(); } catch (_) {} };
    o.start(t0); o.stop(t0 + 0.11);
  }
}

function gull() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = 2 + ((Math.random() * 3) | 0);
  const pan = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.82);
  const distK = rand(0.45, 0.95);
  const r = room();
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1720; f.Q.value = 2.2;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200 + distK * 1800;
    const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = pan;
    const t0 = t + i * 0.32;
    o.frequency.setValueAtTime(980, t0);
    o.frequency.exponentialRampToValueAtTime(1240, t0 + 0.055);
    o.frequency.exponentialRampToValueAtTime(690, t0 + 0.26);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.028 * distK, t0 + 0.032);
    g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.28);
    o.connect(f); f.connect(lp); lp.connect(g); g.connect(p); p.connect(duck);
    let sg = null;
    if (r) { sg = ctx.createGain(); sg.gain.value = 0.14; p.connect(sg); sg.connect(r); }
    o.onended = () => { try { o.disconnect(); f.disconnect(); lp.disconnect(); g.disconnect(); p.disconnect(); if (sg) sg.disconnect(); } catch (_) {} };
    o.start(t0); o.stop(t0 + 0.31);
  }
}

function car() {
  const t = ctx.currentTime;
  const s = noiseSrc();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = ctx.createGain(); const p = ctx.createStereoPanner();
  const dir = Math.random() < 0.5 ? -1 : 1;
  p.pan.setValueAtTime(-dir, t); p.pan.linearRampToValueAtTime(dir, t + 3.5);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 1.6); g.gain.linearRampToValueAtTime(0, t + 3.6);
  f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(900, t + 1.7); f.frequency.linearRampToValueAtTime(300, t + 3.6);
  s.connect(f); f.connect(g); g.connect(p); p.connect(duck);
  s.start(t); s.stop(t + 3.7);
}

function dipper() {
  const t = ctx.currentTime;
  for (let i = 0; i < 2 + ((Math.random() * 3) | 0); i++) {
    const o = ctx.createOscillator(); o.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 4;
    const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = rand(-0.6, 0.6);
    const t0 = t + i * 0.11;
    o.frequency.setValueAtTime(5400, t0); o.frequency.exponentialRampToValueAtTime(4300, t0 + 0.04);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.02, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.05);
    o.connect(f); f.connect(g); g.connect(p); p.connect(duck);
    o.start(t0); o.stop(t0 + 0.06);
  }
}

function owl() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const pan = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.88);
  const r = room();
  [[0, 0.5], [0.9, 0.18], [1.15, 0.6]].forEach(([d, len]) => {
    const o = ctx.createOscillator(); o.type = 'sine';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 920;
    const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = pan;
    const t0 = t + d;
    o.frequency.setValueAtTime(392, t0); o.frequency.linearRampToValueAtTime(438, t0 + len * 0.3); o.frequency.linearRampToValueAtTime(376, t0 + len);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.028, t0 + 0.06); g.gain.linearRampToValueAtTime(0, t0 + len);
    o.connect(lp); lp.connect(g); g.connect(p); p.connect(duck);
    let sg = null;
    if (r) { sg = ctx.createGain(); sg.gain.value = 0.24; p.connect(sg); sg.connect(r); }
    o.onended = () => { try { o.disconnect(); lp.disconnect(); g.disconnect(); p.disconnect(); if (sg) sg.disconnect(); } catch (_) {} };
    o.start(t0); o.stop(t0 + len + 0.05);
  });
}

function iceBoom() {
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  const g = ctx.createGain(); const p = ctx.createStereoPanner();
  const dir = Math.random() < 0.5 ? -1 : 1;
  p.pan.setValueAtTime(dir * 0.8, t); p.pan.linearRampToValueAtTime(-dir * 0.5, t + 1.6);
  o.frequency.setValueAtTime(1600, t); o.frequency.exponentialRampToValueAtTime(90, t + 1.2);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.6);
  const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
  const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.12, t + 0.05); g2.gain.exponentialRampToValueAtTime(0.0005, t + 1.8);
  s.connect(f); f.connect(g2); g2.connect(p);
  o.connect(g); g.connect(p); p.connect(duck);
  o.start(t); o.stop(t + 1.7); s.start(t); s.stop(t + 1.9);
}

function breaker() {
  const t = ctx.currentTime;
  const s = noiseSrc();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass';
  const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = rand(-0.5, 0.5);
  f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(3600, t + 1.1); f.frequency.exponentialRampToValueAtTime(480, t + 3.5);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.055, t + 0.9); g.gain.linearRampToValueAtTime(0.20, t + 1.15); g.gain.exponentialRampToValueAtTime(0.001, t + 3.8);
  s.connect(f); f.connect(g); g.connect(p); p.connect(duck);
  s.start(t); s.stop(t + 3.9);
}

let bucketL = null;
export function setBaitBucket(on, pan = 0.35) {
  if (!ctx) return;
  const pVal = finClamp(pan, -1, 1, 0.35);
  if (on && !bucketL) {
    const aBuf = T('aerator') || noise();
    if (!aBuf) return;
    const src = ctx.createBufferSource(); src.buffer = aBuf; src.loop = true;
    const p = ctx.createStereoPanner(); p.pan.value = pVal;
    const g = ctx.createGain(); g.gain.value = 0; safeTarget(g.gain, 0.01, ctx.currentTime, 0.4);
    src.connect(g); g.connect(p); p.connect(duck); src.start();
    let timer = 0;
    const turn = () => {
      if (!document.hidden) sfx.bucketSplash(0.4, pVal);
      timer = setTimeout(turn, rand(7, 18) * 1000);
    };
    timer = setTimeout(turn, rand(4, 10) * 1000);
    bucketL = {
      src, g, p,
      stop() { clearTimeout(timer); safeTarget(g.gain, 0, ctx.currentTime, 0.2); src.stop(ctx.currentTime + 1.2); }
    };
  } else if (!on && bucketL) {
    bucketL.stop(); bucketL = null;
  } else if (on && bucketL) {
    safeTarget(bucketL.p.pan, pVal, ctx.currentTime, 0.2);
  }
}

let rainPatterBuf = null;
let rainPatterNode = null;
let ambRainTarget = 0;
let ambRainSmooth = 0;
let lastSkyWeatherRain = null;
let rainDropAcc = 0;

/* Synthesize a seamless 2.5s stereo circular buffer of delicate high-passed water-droplet
   surface-tension touches & micro-bubble capillary pings (lazy-built once only when rain > 0). */
function getRainPatterBuf() {
  if (rainPatterBuf || !ctx) return rainPatterBuf;
  const sr = ctx.sampleRate;
  const seconds = 2.5;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  const chL = buf.getChannelData(0);
  const chR = buf.getChannelData(1);
  let seed = 0x6A09E667 >>> 0;
  const rnd = () => {
    seed = (seed + 0x9E3779B9) >>> 0;
    let z = seed;
    z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B);
    z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
  const tau = Math.PI * 2;
  const dropEvents = 136;
  for (let e = 0; e < dropEvents; e++) {
    const i0 = Math.floor(rnd() * len);
    const pan = (rnd() * 2 - 1) * 0.84;
    const angle = (pan + 1) * (Math.PI * 0.25);
    const gL = Math.cos(angle), gR = Math.sin(angle);
    const distAtt = 0.28 + 0.72 * Math.pow(rnd(), 1.35);

    // 1. Delicate high-passed water-skin meniscus touch (1600..3650 Hz, 2.2..4.6 ms)
    const durTouch = 0.0022 + rnd() * 0.0024;
    const nTouch = Math.max(12, Math.floor(durTouch * sr));
    const fTouch0 = 1600 + rnd() * 2050;
    const fTouch1 = fTouch0 * (0.76 + rnd() * 0.16);
    const ampTouch = (0.11 + rnd() * 0.12) * distAtt;
    let phT = rnd() * tau;
    for (let k = 0; k < nTouch; k++) {
      const u = k / nTouch;
      const win = (0.5 - 0.5 * Math.cos(tau * u)) * Math.exp(-u * 2.4);
      const fq = fTouch0 + (fTouch1 - fTouch0) * u;
      phT += tau * fq / sr;
      const s = Math.sin(phT) * win * ampTouch;
      const idx = (i0 + k) % len;
      chL[idx] += s * gL;
      chR[idx] += s * gR;
    }

    // 2. Crystalline capillary micro-bubble upward chirp ("滴·答" 940..1820 Hz -> 1.34x, ~32% of drops)
    if (rnd() < 0.34) {
      const iBubble = (i0 + Math.floor((0.0018 + rnd() * 0.0025) * sr)) % len;
      const durBub = 0.0095 + rnd() * 0.0095;
      const nBub = Math.max(24, Math.floor(durBub * sr));
      const fB0 = 940 + rnd() * 880;
      const fB1 = Math.min(3400, fB0 * (1.28 + rnd() * 0.12));
      const ampBub = (0.075 + rnd() * 0.085) * distAtt;
      let phB = rnd() * tau;
      for (let k = 0; k < nBub; k++) {
        const u = k / nBub;
        const win = Math.sin(Math.PI * u) * Math.exp(-u * 2.1);
        const fq = fB0 + (fB1 - fB0) * (u * u);
        phB += tau * fq / sr;
        const s = (Math.sin(phB) + 0.16 * Math.sin(phB * 2.0)) * win * ampBub;
        const idx = (iBubble + k) % len;
        chL[idx] += s * gL;
        chR[idx] += s * gR;
      }
    }
  }

  let meanL = 0, meanR = 0, peak = 0;
  for (let i = 0; i < len; i++) { meanL += chL[i]; meanR += chR[i]; }
  meanL /= len; meanR /= len;
  for (let i = 0; i < len; i++) {
    chL[i] -= meanL;
    chR[i] -= meanR;
    const m = Math.max(Math.abs(chL[i]), Math.abs(chR[i]));
    if (m > peak) peak = m;
  }
  if (peak > 1e-5) {
    const scale = 0.40 / peak;
    for (let i = 0; i < len; i++) { chL[i] *= scale; chR[i] *= scale; }
  }
  rainPatterBuf = buf;
  return rainPatterBuf;
}

function stopRainPatterNode() {
  if (!rainPatterNode) return;
  const n = rainPatterNode;
  rainPatterNode = null;
  try { n.src.stop(); } catch (_) {}
  try {
    n.src.disconnect();
    n.hp.disconnect();
    n.lp.disconnect();
    n.g.disconnect();
    if (n.sg) n.sg.disconnect();
  } catch (_) {}
}

function ensureRainPatterNode() {
  if (rainPatterNode || !ctx) return rainPatterNode;
  const buf = getRainPatterBuf();
  if (!buf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 820;
  hp.Q.value = 0.65;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 4500;
  lp.Q.value = 0.55;
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  src.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  g.connect(duck);
  let sg = null;
  const r = room();
  if (r) {
    sg = ctx.createGain();
    sg.gain.value = 0.15;
    g.connect(sg);
    sg.connect(r);
  }
  src.start(ctx.currentTime, Math.random() * buf.duration);
  rainPatterNode = { src, hp, lp, g, sg };
  return rainPatterNode;
}

/* Delicate spatial single droplet kissing calm pond water or lotus pad */
function playRainWaterDroplet(rainAmt = 0.8) {
  if (!ctx || fight.on) return;
  const t = ctx.currentTime;
  const rk = finClamp(rainAmt, 0.05, 1.5, 0.8);
  const panVal = worldAzimuthPan(rand(-Math.PI, Math.PI), 0.88);
  const distK = rand(0.35, 0.92);
  const f0 = rand(960, 1980);
  const dur = rand(0.014, 0.025);

  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.min(3400, f0 * 1.34), t + dur);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 780;
  hp.Q.value = 0.65;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = finClamp(2400 + distK * 1900, 2100, 4600, 3400);

  const g = ctx.createGain();
  const pk = posGain((0.0036 + 0.0052 * Math.min(1.2, rk)) * distK, 0.00015);
  env(g, t, 0.0016, pk, dur);

  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  o.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  const out = p || g;
  if (p) {
    p.pan.value = panVal;
    g.connect(p);
  }
  out.connect(duck);
  let sg = null;
  const r = room();
  if (r) {
    sg = ctx.createGain();
    sg.gain.value = 0.14 * (1.15 - distK * 0.5);
    out.connect(sg);
    sg.connect(r);
  }
  o.onended = () => {
    try { o.disconnect(); hp.disconnect(); lp.disconnect(); g.disconnect(); if (p) p.disconnect(); if (sg) sg.disconnect(); } catch (_) {}
  };
  o.start(t);
  o.stop(t + dur + 0.015);
}

export function setRain(rain = 0) {
  ambRainTarget = finClamp(rain, 0, 1.6, 0);
  if (!ctx) return;
  const now = ctx.currentTime;
  if (ambRainTarget > 0.005) {
    const pn = ensureRainPatterNode();
    if (pn) {
      const patterG = 0.058 * clamp(ambRainTarget, 0, 1.25);
      safeTarget(pn.g.gain, patterG, now, 0.28, 0);
    }
  } else if (rainPatterNode) {
    safeTarget(rainPatterNode.g.gain, 0, now, 0.25, 0);
  }
}

export function setAmbience(kind, { night = 0, rain = 0 } = {}) {
  ambRainTarget = finClamp(rain, 0, 1.6, 0);
  if (!ctx) return;
  const nightK = finClamp(night, 0, 1, 0);
  const rainK = ambRainTarget;
  stopLoops();
  if (rainK <= 0.005 && rainPatterNode) {
    stopRainPatterNode();
    ambRainSmooth = 0;
  }
  amb.gain.cancelScheduledValues(ctx.currentTime);
  amb.gain.setValueAtTime(0, ctx.currentTime);
  amb.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.5);
  duck.gain.cancelScheduledValues(ctx.currentTime);
  safeTarget(duck.gain, 1, ctx.currentTime, 0.3);
  if (kind === 'sea') {
    loopNoise('swell', { type: 'lowpass', freq: 390, q: 0.52, gain: 0.17, lfo: 0.095, lfoDepth: 0.78, panDrift: 0.22 });
    loopNoise('breeze', { type: 'bandpass', freq: 1250, q: 0.65, gain: 0.014, lfo: 0.08, lfoDepth: 0.88, lp: 3100, panDrift: 0.45 });
    scheduler('hullLap', () => rand(1.8, 4.6), () => shoreLap(true));
    scheduler('gulls', () => rand(6, 15), gull);
  } else if (kind === 'stream') {
    loopNoise('rush', { type: 'bandpass', freq: 780, q: 0.55, gain: 0.052, lfo: 0.21, lfoDepth: 0.42, lp: 2800, panDrift: 0.25 });
    loopNoise('roar', { type: 'lowpass', freq: 240, q: 0.48, gain: 0.072, lfo: 0.09, lfoDepth: 0.34 });
    loopNoise('riffle', { type: 'bandpass', freq: 1620, q: 1.05, gain: 0.013, lfo: 0.44, lfoDepth: 0.58, lp: 3400, panDrift: 0.48 });
    scheduler('stoneLap', () => rand(1.6, 4.2), () => shoreLap(false));
    scheduler('reeds', () => rand(4.5, 11), reedRustle);
    scheduler('rises', () => rand(7.5, 18), ambientRise);
    if (nightK > 0.5) scheduler('owl', () => rand(9, 20), owl);
    else scheduler('birds', () => rand(3.2, 9.5), Math.random() < 0.6 ? chirp : dipper);
  } else if (kind === 'ice') {
    loopNoise('wind', { type: 'bandpass', freq: 440, q: 0.72, gain: 0.052, lfo: 0.055, lfoDepth: 0.88, lp: 1850, panDrift: 0.5 });
    loopNoise('gust', { type: 'bandpass', freq: 1450, q: 0.85, gain: 0.008, lfo: 0.12, lfoDepth: 0.92, lp: 2900, panDrift: 0.55 });
    scheduler('boom', () => rand(14, 40), iceBoom);
    if (nightK > 0.5) scheduler('owl', () => rand(10, 24), owl);
  } else if (kind === 'coast') {
    loopNoise('swell', { type: 'lowpass', freq: 380, q: 0.52, gain: 0.16, lfo: 0.085, lfoDepth: 0.82, panDrift: 0.28 });
    loopNoise('breeze', { type: 'bandpass', freq: 1380, q: 0.62, gain: 0.018, lfo: 0.09, lfoDepth: 0.9, lp: 3300, panDrift: 0.42 });
    scheduler('break', () => rand(5, 9.5), breaker);
    scheduler('stoneLap', () => rand(2.2, 5.2), () => shoreLap(false));
    scheduler('gulls', () => rand(5.5, 14), gull);
  } else {
    loopNoise('lap', { type: 'bandpass', freq: 520, q: 0.92, gain: 0.026, lfo: 0.36, lfoDepth: 0.84, lp: 1950, panDrift: 0.32 });
    loopNoise('wind', { type: 'lowpass', freq: 320, q: 0.48, gain: 0.032, lfo: 0.065, lfoDepth: 0.78, panDrift: 0.38 });
    scheduler('stoneLap', () => rand(2.4, 6.2), () => shoreLap(false));
    scheduler('reeds', () => rand(3.8, 9.5), reedRustle);
    scheduler('rises', () => rand(6.5, 16.5), ambientRise);
    if (kind === 'ditch') {
      loopNoise('traffic', { type: 'lowpass', freq: 155, q: 0.5, gain: 0.078, lfo: 0.05, lfoDepth: 0.35 });
      scheduler('cars', () => rand(6, 14), car);
    }
    if (nightK > 0.5) {
      scheduler('frogs', () => rand(1.8, 4.5), croak);
      const o = ctx.createOscillator(); o.frequency.value = 4580;
      const am = ctx.createOscillator(); am.frequency.value = 34;
      const ag = ctx.createGain(); ag.gain.value = 0.0042;
      const g = ctx.createGain(); g.gain.value = 0.0042;
      am.connect(ag); ag.connect(g.gain); o.connect(g); g.connect(duck);
      o.start(); am.start();
      loops.insects = { stop() { o.stop(); am.stop(); } };
    } else {
      scheduler('birds', () => rand(2.8, 8.2), chirp);
    }
  }
  if (rainK > 0) {
    const stormK = clamp((rainK - 0.95) / 0.45, 0, 1);
    const softRain = clamp(rainK * (1 - stormK * 0.28), 0, 1.2);
    loopNoise('rain', { type: 'bandpass', freq: 1750, q: 0.42, gain: 0.034 * softRain, lfo: 0.24, lfoDepth: 0.22, lp: 4500, panDrift: 0.18 });
    loopNoise('rainWater', { type: 'bandpass', freq: 1180, q: 0.52, gain: 0.025 * rainK, lfo: 0.31, lfoDepth: 0.28, lp: 3200, panDrift: 0.22 });
    const pn = ensureRainPatterNode();
    if (pn) {
      ambRainSmooth = Math.max(ambRainSmooth, Math.min(0.35, rainK * 0.5));
      safeTarget(pn.g.gain, 0.058 * clamp(rainK, 0, 1.25), ctx.currentTime, 0.35, 0);
    }
    scheduler('rainReeds', () => rand(stormK > 0.2 ? 2.2 : 3.8, stormK > 0.2 ? 5.2 : 8.4), reedRustle);
    if (stormK > 0.02) {
      loopNoise('stormWash', { type: 'lowpass', freq: 340, q: 0.55, gain: 0.026 * stormK, lfo: 0.08, lfoDepth: 0.58, panDrift: 0.34 });
      loopNoise('stormHiss', { type: 'bandpass', freq: 2460, q: 0.38, gain: 0.018 * stormK, lfo: 0.16, lfoDepth: 0.22, lp: 5200, panDrift: 0.26 });
      scheduler('distantThunder', () => rand(10.5, 22.0 - stormK * 5.0), () => sfx.thunder(rand(0.08, 0.24)));
    } else {
      loopNoise('rainLeaf', { type: 'bandpass', freq: 920, q: 0.74, gain: 0.010 + softRain * 0.010, lfo: 0.18, lfoDepth: 0.34, lp: 2400, panDrift: 0.24 });
    }
  }
}

/* ---------- one-shot sounds ---------- */

function env(g, t, a, peak, d) {
  const t0 = Math.max(0, fin(t, 0));
  const att = Math.max(0.001, fin(a, 0.01));
  const dec = Math.max(0.005, fin(d, 0.05));
  const pk = posGain(peak, 0.0002);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(pk, t0 + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + att + dec);
}

const splashBuf = (size) => T(fin(size, 0.5) > 0.45 ? 'splashB' : 'splashS');
const plopBuf = (size) => T(fin(size, 0.3) > 0.36 ? 'plopB' : 'plopS');

/* Clean upward-chirping Helmholtz water-bubble cavity resonance (f0 -> 1.42x over 28-55 ms):
   Models the collapsing underwater air pocket when sinkers, baits, lures, or fish pierce the surface. */
function playLiquidCavity(t0, f0Raw, chirpMul = 1.42, durRaw = 0.038, peak = 0.04, panVal = 0, sendLv = 0.14) {
  if (!ctx) return;
  const f0 = finClamp(f0Raw, 85, 1400, 320);
  const dur = finClamp(durRaw, 0.020, 0.065, 0.038);
  const f1 = finClamp(f0 * chirpMul, f0, 2400, f0 * 1.42);
  const o1 = ctx.createOscillator(); o1.type = 'sine';
  const o2 = ctx.createOscillator(); o2.type = 'sine';
  o1.frequency.setValueAtTime(f0, t0);
  o1.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  o2.frequency.setValueAtTime(f0 * 1.98, t0);
  o2.frequency.exponentialRampToValueAtTime(f1 * 1.98, t0 + dur);
  const g2 = ctx.createGain(); g2.gain.value = 0.11;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.value = finClamp(f1 * 2.35, 480, 3600, 1400);
  const g = ctx.createGain();
  env(g, t0, 0.0022, posGain(peak, 0.0002), dur);
  o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const out = p || g;
  if (p) { p.pan.value = finClamp(panVal, -0.95, 0.95, 0); g.connect(p); }
  out.connect(sfxBus);
  let sg = null;
  const r = sendLv > 0 ? room() : null;
  if (r) { sg = ctx.createGain(); sg.gain.value = sendLv; out.connect(sg); sg.connect(r); }
  o1.onended = () => {
    try { o1.disconnect(); o2.disconnect(); g2.disconnect(); lp.disconnect(); g.disconnect(); if (p) p.disconnect(); if (sg) sg.disconnect(); } catch (_) {}
  };
  o1.start(t0); o2.start(t0);
  o1.stop(t0 + dur + 0.015); o2.stop(t0 + dur + 0.015);
}

function invDistanceGain(distanceM, d0 = 0.85) {
  const d = Math.max(0, fin(distanceM, 0));
  const ref = Math.max(0.15, fin(d0, 0.85));
  return 1 / (1 + d / ref);
}

function cavityRadiusM(size) {
  const k = finClamp(size, 0.02, 2.5, 0.3);
  if (k <= 0.20) return 0.0027 + smooth01((k - 0.02) / 0.18) * 0.0020; // 700-1200 Hz micro plops
  if (k <= 0.85) return 0.0062 + smooth01((k - 0.20) / 0.65) * 0.0040; // 320-520 Hz medium ker-plunk
  return 0.0205 + smooth01(Math.min(1, (k - 0.85) / 1.65)) * 0.0180;   // 85-160 Hz heavy cavity boom
}

function cavityPitchHz(size) {
  return finClamp(3.26 / cavityRadiusM(size), 85, 1200, 320);
}

function splashDistanceProfile(basePan, strength = 0.5) {
  const k = finClamp(strength, 0.02, 2.5, 0.5);
  const d0 = k < 0.20 ? 0.55 : k > 0.85 ? 1.18 : 0.82;
  const d = 0.08 + Math.abs(fin(basePan, 0)) * 0.58 + rand(0.02, 0.58) * (k < 0.20 ? 0.65 : k > 0.85 ? 1.10 : 0.90);
  const gain = invDistanceGain(d, d0);
  return { distanceM: d, gain, sendMul: 0.92 + (1 - gain) * 0.42 };
}

function singingLoadFrac(tensionFrac) {
  return clamp((fin(tensionFrac, 0) - 0.45) / 0.33, 0, 1);
}

function singingLoadSqrt(tensionFrac) {
  return Math.sqrt(singingLoadFrac(tensionFrac));
}

/* Luminous Song-celadon jade-chime / celesta harmonic voice:
   Warm 1.0x fundamental + gentle 2.0x octave + subtle 3.002x twelfth airy shimmer with fast
   exponential upper-partial decay, delicate felt-mallet glaze onset, and 0.24 lakeside reverb send. */
function playCeladonBell(fqRaw, t0, peak = 0.075, decay = 1.25, panVal = 0, sendLv = 0.24) {
  if (!ctx) return;
  const fq = finClamp(fqRaw, 180, 3600, 659.25) * (1 + rand(-0.0016, 0.0016));
  const pk = posGain(peak, 0.0003);
  const dec = finClamp(decay, 0.18, 2.8, 1.2);
  const outBus = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  if (outBus.pan) outBus.pan.value = finClamp(panVal, -0.85, 0.85, 0);
  outBus.connect(sfxBus);
  let sg = null;
  const r = sendLv > 0 ? room() : null;
  if (r) { sg = ctx.createGain(); sg.gain.value = sendLv; outBus.connect(sg); sg.connect(r); }

  // Soft velvet mallet / porcelain rim micro-contact
  const s = noiseSrc();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(3400, fq * 2.6); bp.Q.value = 1.9;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
  const ng = ctx.createGain();
  env(ng, t0, 0.0012, pk * 0.14, 0.0085);
  s.connect(bp); bp.connect(lp); lp.connect(ng); ng.connect(outBus);
  s.start(t0); s.stop(t0 + 0.022);

  // 3-partial Song-celadon jade voicing: 1.0 fundamental + 2.0 octave + 3.002 airy twelfth
  const partials = [
    [1.0,    1.0,   dec,        0.0040],
    [2.0008, 0.23,  dec * 0.56, 0.0030],
    [3.002,  0.082, dec * 0.26, 0.0022]
  ];
  partials.forEach(([ratio, relG, pDec, att], idx) => {
    const fPart = fq * ratio;
    if (fPart > ctx.sampleRate * 0.44) return;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(fPart, t0);
    const pg = ctx.createGain();
    env(pg, t0, att, pk * relG, pDec);
    o.connect(pg); pg.connect(outBus);
    if (idx === 0) {
      o.onended = () => {
        try { o.disconnect(); pg.disconnect(); outBus.disconnect(); if (sg) sg.disconnect(); } catch (_) {}
      };
    } else {
      o.onended = () => { try { o.disconnect(); pg.disconnect(); } catch (_) {} };
    }
    o.start(t0); o.stop(t0 + att + pDec + 0.04);
  });
}

export const sfx = {
  /* thunder: a crack for a near strike, then a long low roll */
  thunder(near = 0.5) {
    if (!ctx) return;
    const nr = finClamp(near, 0, 1, 0.5);
    const t = ctx.currentTime;
    const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(300 + nr * 2500, t); f.frequency.exponentialRampToValueAtTime(90, t + 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 + nr * 0.5, t + 0.04 + (1 - nr) * 0.4);
    g.gain.setValueAtTime(0.25 + nr * 0.4, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 + (1 - nr) * 2);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 2.2; const lg = ctx.createGain(); lg.gain.value = 0.12;
    lfo.connect(lg); lg.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 7); lfo.start(t); lfo.stop(t + 7);
  },
  /* the auger biting ice: a short gritty scrape */
  crunch(k = 1) {
    if (!ctx) return;
    const kv = finClamp(k, 0.05, 2, 1);
    const t = ctx.currentTime;
    const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = rand(900, 1800); f.Q.value = 1.4;
    const g = ctx.createGain(); env(g, t, 0.005, 0.09 * kv, 0.07);
    const p = ctx.createStereoPanner(); p.pan.value = rand(-0.2, 0.2);
    s.connect(f); f.connect(g); g.connect(p); p.connect(sfxBus); s.start(t); s.stop(t + 0.12);
  },
  /* breaking through ice: hollow low surge + water rushing up the bore */
  gurgle() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(140, t);
    f.frequency.exponentialRampToValueAtTime(340, t + 0.18);
    f.frequency.exponentialRampToValueAtTime(160, t + 0.52);
    const g = ctx.createGain(); env(g, t, 0.015, 0.34, 0.52);
    s.connect(f); f.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + 0.62);
    play(T('plopB'), { gain: 0.24, rate: 0.85, at: 0.08 });
  },
  /* the tip-up flag springing up: a metallic spring twang */
  boing() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.08);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 18; const lg = ctx.createGain(); lg.gain.value = 60;
    lfo.connect(lg); lg.connect(o.frequency);
    const g = ctx.createGain(); env(g, t, 0.005, 0.22, 0.6);
    o.connect(g); g.connect(sfxBus); o.start(t); lfo.start(t); o.stop(t + 0.7); lfo.stop(t + 0.7);
  },
  /* Carbon blank compressing air on the cast or strike ("呼——！"):
     Layer 1: Solid low-mid blank & forearm air-compression core (155 -> 490..780 -> 175 Hz, Q = 0.82)
     Layer 2: Fast rod-tip whip shear peaking just behind the blank load (480 -> 1250..1920 -> 390 Hz, Q = 1.0) */
  whoosh(power = 1) {
    if (!ctx) return;
    const p = finClamp(power, 0.05, 1.8, 0.7);
    const t = ctx.currentTime;
    const dur = 0.28 + Math.min(1.2, p) * 0.20;
    const apex = 0.065 + Math.min(1.2, p) * 0.05;

    // Layer 1: Low-mid carbon blank air-compression body ("呼——！")
    const sBody = noiseSrc();
    const fBody = ctx.createBiquadFilter(); fBody.type = 'bandpass'; fBody.Q.value = 0.82;
    fBody.frequency.setValueAtTime(155, t);
    fBody.frequency.exponentialRampToValueAtTime(460 + p * 270, t + apex);
    fBody.frequency.exponentialRampToValueAtTime(175, t + dur);
    const gBody = ctx.createGain();
    env(gBody, t, apex * 0.85, 0.16 + p * 0.24, dur - apex * 0.65);
    sBody.connect(fBody); fBody.connect(gBody); gBody.connect(sfxBus);
    sBody.start(t); sBody.stop(t + dur + 0.06);

    // Layer 2: Crisp tip-section aerodynamic cut
    const sTip = noiseSrc();
    const fTip = ctx.createBiquadFilter(); fTip.type = 'bandpass'; fTip.Q.value = 1.02;
    const tTip = t + 0.015;
    fTip.frequency.setValueAtTime(480, tTip);
    fTip.frequency.exponentialRampToValueAtTime(1180 + p * 680, tTip + apex * 0.9);
    fTip.frequency.exponentialRampToValueAtTime(380, tTip + dur * 0.88);
    const lpTip = ctx.createBiquadFilter(); lpTip.type = 'lowpass'; lpTip.frequency.value = 3400;
    const gTip = ctx.createGain();
    env(gTip, tTip, apex * 0.7, 0.04 + p * 0.085, dur * 0.82);
    sTip.connect(fTip); fTip.connect(lpTip); lpTip.connect(gTip); gTip.connect(sfxBus);
    sTip.start(tTip); sTip.stop(tTip + dur + 0.05);
  },
  /* Fly-cast backcast golden sweet-spot cue:
     Feather-light tapered fly-line aerodynamic taut snap + warm harmonic air whisper */
  flySweet(power = 0.7) {
    if (!ctx) return;
    const p = finClamp(power, 0.2, 1.4, 0.7);
    const t = ctx.currentTime;
    // Layer 1: Crisp, gentle air-shear tip snap as the backcast loop straightens
    const s = noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(920, t);
    bp.frequency.exponentialRampToValueAtTime(1720 + p * 320, t + 0.045);
    bp.frequency.exponentialRampToValueAtTime(1080, t + 0.16);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    const g = ctx.createGain();
    env(g, t, 0.012, 0.032 + p * 0.018, 0.15);
    s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + 0.22);

    // Layer 2: Soft warm harmonic breath (pure sine fifth, zero harshness)
    [[587.33, 0.020, 0.19], [880.0, 0.012, 0.15]].forEach(([fq, pk, dec], idx) => {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(fq, t + idx * 0.012);
      const og = ctx.createGain();
      env(og, t + idx * 0.012, 0.008, pk * (0.8 + 0.2 * p), dec);
      o.connect(og); og.connect(sfxBus);
      const r = room();
      if (r) {
        const sg = ctx.createGain(); sg.gain.value = 0.12;
        og.connect(sg); sg.connect(r);
        o.onended = () => { try { o.disconnect(); og.disconnect(); sg.disconnect(); } catch (_) {} };
      }
      o.start(t + idx * 0.012); o.stop(t + idx * 0.012 + dec + 0.04);
    });
  },
  /* Bait, sinker, float, dry fly or heavy jig entering the water:
     Scales smoothly across 0.02..2.2 with physical Helmholtz water-bubble cavity resonance
     (520->740 Hz crisp "啵/叮咚" for small sinkers/baits, 185->265 Hz rich "咕咚" for lures). */
  plop(size = 0.3, panHint = null) {
    const k = finClamp(size, 0.02, 2.2, 0.3);
    const basePan = panHint != null ? finClamp(panHint, -0.75, 0.75, 0) : rand(-0.1, 0.1);
    const dist = splashDistanceProfile(basePan, k);
    const gain = (k < 0.20
      ? 0.036 + k * 0.42
      : k <= 1.0
        ? 0.12 + k * 0.26
        : 0.38 + Math.min(1.2, k - 1.0) * 0.16) * dist.gain;
    const rate = k < 0.20
      ? finClamp(1.48 - k * 1.15 + rand(-0.04, 0.04), 1.18, 1.56, 1.35)
      : finClamp(1.25 - Math.min(1.5, k) * 0.34 + rand(-0.04, 0.04), 0.64, 1.32, 1.0);
    play(plopBuf(k), { gain, rate, pan: basePan, send: (0.10 + Math.min(0.10, k * 0.08)) * dist.sendMul });
    if (!ctx) return;
    const t = ctx.currentTime;

    // Piecewise Minnaert cavity pitch: dry flies high and delicate, medium lures crisp, heavy plunges deep.
    const cavF0 = cavityPitchHz(k);
    const cavDur = finClamp(0.028 + Math.min(1.1, k) * 0.024, 0.028, 0.054, 0.036);
    const cavPeak = (k < 0.20 ? (0.012 + k * 0.095) : (0.028 + Math.min(1.1, k) * 0.034)) * dist.gain;
    const tPinch = t + 0.0045 + Math.min(0.008, k * 0.006);
    playLiquidCavity(tPinch, cavF0 * rand(0.97, 1.03), 1.42, cavDur, cavPeak, basePan, 0.14 * dist.sendMul);
    if (k >= 0.10 && k <= 0.95) {
      playLiquidCavity(
        tPinch + 0.020 + k * 0.012,
        Math.min(k < 0.20 ? 1200 : 860, cavF0 * (k < 0.20 ? 1.08 : 1.36)),
        1.36,
        cavDur * 0.64,
        cavPeak * 0.28,
        basePan + rand(-0.05, 0.05),
        0.12 * dist.sendMul
      );
    }

    if (k > 0.88) {
      const hv = clamp((k - 0.88) / 1.25, 0.08, 1);
      const sCav = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.95;
      bp.frequency.setValueAtTime(164 - hv * 26, t);
      bp.frequency.exponentialRampToValueAtTime(98, t + 0.18 + hv * 0.18);
      const hpCav = ctx.createBiquadFilter(); hpCav.type = 'highpass'; hpCav.frequency.value = 95;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 265;
      const g = ctx.createGain();
      env(g, t, 0.006, (0.052 + hv * 0.14) * dist.gain, 0.18 + hv * 0.22);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      sCav.connect(bp); bp.connect(hpCav); hpCav.connect(lp); lp.connect(g);
      if (p) { p.pan.value = basePan; g.connect(p); p.connect(sfxBus); }
      else g.connect(sfxBus);
      sCav.start(t); sCav.stop(t + 0.48);
    }
  },
  /* Fish jump, trophy surface break, heavy jig/chum plunge, or landing-net scoop:
     4-layer stereo hydrodynamic synthesis (1: low water displacement >= 95 Hz,
     2: liquid Helmholtz air-pocket collapse 185->263 Hz "咕咚/哗", 3: stereo mid wave churn,
     4: high falling water-droplet scatter, with open-waterside reverb depth).
     Backward-compatible: splash(size, pan) OR splash({ weightG, pan, kind }). */
  splash(size = 1, panHint = null) {
    if (size && typeof size === 'object') return sfx.waterEntry(size);
    const k = finClamp(size, 0.05, 2.5, 0.8);
    const basePan = panHint != null ? finClamp(panHint, -0.75, 0.75, 0) : rand(-0.15, 0.15);
    diagSlimshi.lastSplashPan = basePan;
    diagSlimshi.lastSplashHz = cavityPitchHz(k);
    const dist = splashDistanceProfile(basePan, k);
    const spGain = (k < 0.25 ? 0.045 + k * 0.42 : 0.15 + Math.min(1.9, k) * 0.22) * dist.gain;
    const spRate = k < 0.25
      ? finClamp(1.38 - k * 0.72 + rand(-0.04, 0.04), 1.12, 1.46, 1.25)
      : finClamp(1.20 - Math.min(1.8, k) * 0.28 + rand(-0.04, 0.04), 0.62, 1.35, 1);
    play(splashBuf(k), {
      gain: spGain,
      rate: spRate,
      pan: basePan,
      send: (0.14 + Math.min(0.10, k * 0.06)) * dist.sendMul
    });
    if (!ctx) return;
    const t = ctx.currentTime;
    if (k < 0.22) {
      const microF0 = cavityPitchHz(k);
      playLiquidCavity(
        t + 0.0035,
        microF0 * rand(0.98, 1.03),
        1.34,
        0.022 + k * 0.030,
        (0.010 + k * 0.050) * dist.gain,
        basePan,
        0.12 * dist.sendMul
      );
      return;
    }
    const w = clamp((k - 0.18) / 1.85, 0.06, 1.15);

    // 1. Low-frequency water-mass displacement surge (strictly >= 95 Hz, zero < 90 Hz boom)
    {
      const sCav = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.88;
      bp.frequency.setValueAtTime(178 - w * 32, t);
      bp.frequency.exponentialRampToValueAtTime(Math.max(96, 114 - w * 16), t + 0.18 + w * 0.24);
      const hpCav = ctx.createBiquadFilter(); hpCav.type = 'highpass'; hpCav.frequency.value = 95;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 285;
      const g = ctx.createGain();
      env(g, t, 0.006, (0.056 + w * 0.20) * dist.gain, 0.20 + w * 0.28);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      sCav.connect(bp); bp.connect(hpCav); hpCav.connect(lp); lp.connect(g);
      if (p) { p.pan.value = finClamp(basePan * 0.6, -1, 1, 0); g.connect(p); p.connect(sfxBus); }
      else g.connect(sfxBus);
      sCav.start(t); sCav.stop(t + 0.58);
    }

    // 2. Minnaert bubble-cavity boom tracks cavity radius: medium splashes stay 320-520 Hz,
    // while big marlin/tuna/pike breaches fall into the 85-160 Hz chesty boom range.
    const cavF0 = cavityPitchHz(k);
    const cavDur = finClamp(0.044 + w * 0.010, 0.040, 0.055, 0.048);
    playLiquidCavity(t + 0.011, cavF0 * rand(0.97, 1.03), 1.42, cavDur, (0.030 + w * 0.042) * dist.gain, basePan * 0.8, 0.16 * dist.sendMul);
    playLiquidCavity(t + 0.048 + rand(0, 0.012), Math.min(1200, cavF0 * (k > 0.85 ? 1.18 : 1.56)), 1.38, 0.032, (0.014 + w * 0.018) * dist.gain, basePan + rand(-0.18, 0.18), 0.14 * dist.sendMul);
    if (k > 0.85) {
      const boomF0 = finClamp(cavF0 * rand(0.97, 1.02), 85, 160, 122);
      playLiquidCavity(t + 0.007, boomF0, 1.22, finClamp(0.052 + w * 0.020, 0.050, 0.082, 0.064), (0.040 + w * 0.070) * dist.gain, basePan * 0.55, 0.20 * dist.sendMul);
      const boom = ctx.createOscillator(); boom.type = 'sine';
      boom.frequency.setValueAtTime(Math.max(85, boomF0 * 0.92), t + 0.004);
      boom.frequency.exponentialRampToValueAtTime(Math.max(58, boomF0 * 0.62), t + 0.20 + w * 0.12);
      const boomHp = ctx.createBiquadFilter(); boomHp.type = 'highpass'; boomHp.frequency.value = 52;
      const boomLp = ctx.createBiquadFilter(); boomLp.type = 'lowpass'; boomLp.frequency.value = 175;
      const boomG = ctx.createGain();
      env(boomG, t + 0.004, 0.005, (0.040 + w * 0.060) * dist.gain, 0.22 + w * 0.12);
      boom.connect(boomHp); boomHp.connect(boomLp); boomLp.connect(boomG); boomG.connect(sfxBus);
      boom.start(t + 0.004); boom.stop(t + 0.32 + w * 0.10);
    }

    // 3. Mid-frequency stereo wave churn & net-rim wash ("中频浪花翻涌", 320-1180 Hz)
    const spread = 0.16 + w * 0.24;
    [-1, 1].forEach((side, idx) => {
      const t0 = t + 0.005 + idx * 0.011;
      const sMid = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.74;
      bp.frequency.setValueAtTime(760 - idx * 90, t0);
      bp.frequency.exponentialRampToValueAtTime(320 + w * 60, t0 + 0.24 + w * 0.26);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2250;
      const g = ctx.createGain();
      env(g, t0, 0.008, (0.042 + w * 0.105) * (idx === 0 ? 1 : 0.92) * dist.gain, 0.26 + w * 0.30);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      sMid.connect(bp); bp.connect(lp); lp.connect(g);
      if (p) { p.pan.value = finClamp(basePan + side * spread, -0.95, 0.95, 0); g.connect(p); p.connect(sfxBus); }
      else g.connect(sfxBus);
      sMid.start(t0); sMid.stop(t0 + 0.64);
    });

    // 3. High-frequency falling water-droplet scatter tail ("高频水珠散落", <= 4.5 kHz, zero hiss)
    const dropCount = 2 + Math.round(w * 4) + (k > 0.85 ? 2 : 0);
    for (let i = 0; i < dropCount; i++) {
      const td = t + 0.038 + i * (0.028 + rand(0.006, 0.026));
      const sDr = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.05;
      const f0 = rand(1850, 3250);
      bp.frequency.setValueAtTime(f0, td);
      bp.frequency.exponentialRampToValueAtTime(f0 * 0.66, td + 0.08 + w * 0.07);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4500;
      const g = ctx.createGain();
      const fall = Math.pow(1 - i / (dropCount + 1), 0.85);
      env(g, td, 0.004, (0.018 + w * 0.042) * fall * dist.gain, 0.075 + rand(0.02, 0.08));
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      sDr.connect(bp); bp.connect(lp); lp.connect(g);
      if (p) { p.pan.value = finClamp(basePan + rand(-0.48, 0.48), -0.95, 0.95, 0); g.connect(p); p.connect(sfxBus); }
      else g.connect(sfxBus);
      sDr.start(td); sDr.stop(td + 0.22);
    }
  },
  /* Fish slapping down on deck planks, bank, ice, or rock */
  deckSlap(size = 0.6, surface = 'deck') {
    const k = finClamp(size, 0, 1.5, 0.6);
    const sf = TEXTURES['slap_' + surface] ? surface : 'bank';
    play(T('slap_' + sf), { gain: 0.26 + k * 0.36, rate: 1.1 - k * 0.2, send: surface === 'deck' ? 0.25 : 0, pan: rand(-0.2, 0.2) });
  },
  /* Fish turning over in the bait bucket */
  bucketSplash(k = 0.5, pan = 0.35) {
    const kv = finClamp(k, 0, 1, 0.5);
    play(T('bucket'), { gain: 0.1 + kv * 0.26, rate: rand(0.95, 1.1), pan: finClamp(pan, -1, 1, 0.35) });
  },
  lureBottomTap(kind = 'rock', intensity = 0.5) {
    if (!ctx) return;
    const k = finClamp(intensity, 0.08, 1.4, 0.5);
    const t = ctx.currentTime;
    const type = kind === 'wood' || kind === 'weed' || kind === 'silt' ? kind : 'rock';
    const pan = rand(-0.18, 0.18);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; p.connect(sfxBus); }
    const dest = p || sfxBus;

    if (type === 'rock') {
      for (let i = 0; i < 2; i++) {
        const tt = t + i * (0.028 + 0.012 * Math.min(1, k));
        const s = noiseSrc();
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.25;
        bp.frequency.setValueAtTime(1750 + k * 820, tt);
        bp.frequency.exponentialRampToValueAtTime(980 + k * 220, tt + 0.05);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
        const g = ctx.createGain();
        env(g, tt, 0.0015, (0.022 + k * 0.040) * (i ? 0.78 : 1.0), 0.035);
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(1320 + k * 620, tt);
        o.frequency.exponentialRampToValueAtTime(760, tt + 0.032);
        const og = ctx.createGain();
        env(og, tt, 0.0012, 0.010 + k * 0.018, 0.026);
        s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
        o.connect(og); og.connect(dest);
        s.start(tt); s.stop(tt + 0.07);
        o.start(tt); o.stop(tt + 0.05);
      }
    } else if (type === 'wood') {
      const s = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.32;
      bp.frequency.setValueAtTime(620 + k * 240, t);
      bp.frequency.exponentialRampToValueAtTime(340, t + 0.08);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
      const g = ctx.createGain();
      env(g, t, 0.0025, 0.030 + k * 0.055, 0.075);
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(430 + k * 140, t);
      o.frequency.exponentialRampToValueAtTime(210, t + 0.07);
      const og = ctx.createGain();
      env(og, t, 0.002, 0.018 + k * 0.026, 0.065);
      s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
      o.connect(og); og.connect(dest);
      s.start(t); s.stop(t + 0.11);
      o.start(t); o.stop(t + 0.09);
    } else if (type === 'weed') {
      const s = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.95;
      bp.frequency.setValueAtTime(980 + k * 240, t);
      bp.frequency.exponentialRampToValueAtTime(520, t + 0.045);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      const g = ctx.createGain();
      env(g, t, 0.0018, 0.016 + k * 0.022, 0.040);
      s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
      s.start(t); s.stop(t + 0.07);
      if (k > 0.72) {
        const tt = t + 0.018;
        const pop = noiseSrc();
        const fp = ctx.createBiquadFilter(); fp.type = 'bandpass'; fp.Q.value = 1.4;
        fp.frequency.setValueAtTime(1320, tt);
        fp.frequency.exponentialRampToValueAtTime(620, tt + 0.038);
        const gp = ctx.createGain();
        env(gp, tt, 0.0016, 0.022 + k * 0.030, 0.048);
        pop.connect(fp); fp.connect(gp); gp.connect(dest);
        pop.start(tt); pop.stop(tt + 0.075);
      }
    } else {
      const s = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.82;
      bp.frequency.setValueAtTime(220 + k * 90, t);
      bp.frequency.exponentialRampToValueAtTime(120, t + 0.10);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 840;
      const g = ctx.createGain();
      env(g, t, 0.0035, 0.028 + k * 0.042, 0.10);
      s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
      s.start(t); s.stop(t + 0.13);
      play(plopBuf(0.2), { gain: 0.05 + k * 0.04, rate: 1.24, pan, bus: sfxBus, at: 0.012 });
    }
  },
  rodDragged() { play(T('rodDragged'), { gain: 0.45, pan: 0.2, send: 0.15 }); },
  rodSnap() { play(T('rodCrack'), { gain: 0.55, pan: 0.05, send: 0.35 }); },
  lineSnap() { play(T('lineBreak'), { gain: 0.45, pan: 0.05, send: 0.2 }); },
  snap() { sfx.lineSnap(); },
  /* Delicate bamboo / jade counter tick: 1350 Hz damped resonant ping + crisp 3.2 kHz silk transient */
  tick() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = 1 + rand(-0.025, 0.025);
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (out.pan) out.pan.value = rand(-0.05, 0.05);
    out.connect(sfxBus);
    let sg = null;
    const r = room();
    if (r) { sg = ctx.createGain(); sg.gain.value = 0.045; out.connect(sg); sg.connect(r); }

    // 1. Tiny crisp 3.2 kHz silk contact transient
    const s = noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200 * p; bp.Q.value = 2.4;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800;
    const ng = ctx.createGain(); env(ng, t, 0.0006, 0.015, 0.0042);
    s.connect(bp); bp.connect(lp); lp.connect(ng); ng.connect(out);
    s.start(t); s.stop(t + 0.012);

    // 2. 1350 Hz damped bamboo/jade resonant ping + subtle inharmonic node partial
    const o1 = ctx.createOscillator(); o1.type = 'sine';
    o1.frequency.setValueAtTime(1385 * p, t);
    o1.frequency.exponentialRampToValueAtTime(1350 * p, t + 0.009);
    const g1 = ctx.createGain(); env(g1, t, 0.0009, 0.032, 0.028);
    const o2 = ctx.createOscillator(); o2.type = 'sine';
    o2.frequency.setValueAtTime(1350 * 2.38 * p, t);
    const g2 = ctx.createGain(); env(g2, t, 0.0007, 0.0075, 0.011);
    o1.connect(g1); g1.connect(out);
    o2.connect(g2); g2.connect(out);
    o1.onended = () => { try { o1.disconnect(); g1.disconnect(); o2.disconnect(); g2.disconnect(); out.disconnect(); if (sg) sg.disconnect(); } catch (_) {} };
    o1.start(t); o2.start(t);
    o1.stop(t + 0.045); o2.stop(t + 0.022);
  },
  /* Tactile rosewood & celadon micro-switch:
     2.5 ms velvet-filtered finger contact transient (1800 Hz soft bandpass) + warm 440->260 Hz
     short rosewood body resonance + subtle ±3% pitch humanization & 0.08 lakeside room() send */
  click() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = 1 + rand(-0.03, 0.03);
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (out.pan) out.pan.value = rand(-0.06, 0.06);
    out.connect(sfxBus);
    let sg = null;
    const r = room();
    if (r) { sg = ctx.createGain(); sg.gain.value = 0.08; out.connect(sg); sg.connect(r); }

    // 1. 2.5 ms velvet-filtered finger contact transient (1800 Hz soft bandpass)
    const s = noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 * p; bp.Q.value = 1.65;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    const ng = ctx.createGain(); env(ng, t, 0.0007, 0.034, 0.0038);
    s.connect(bp); bp.connect(lp); lp.connect(ng); ng.connect(out);
    s.start(t); s.stop(t + 0.012);

    // 2. Warm 440 -> 260 Hz short rosewood body resonance + crisp celadon glaze detent
    const body = ctx.createOscillator(); body.type = 'sine';
    body.frequency.setValueAtTime(440 * p, t);
    body.frequency.exponentialRampToValueAtTime(260 * p, t + 0.032);
    const bg = ctx.createGain(); env(bg, t, 0.0011, 0.046, 0.036);

    const glaze = ctx.createOscillator(); glaze.type = 'triangle';
    glaze.frequency.setValueAtTime(1120 * p, t);
    glaze.frequency.exponentialRampToValueAtTime(760 * p, t + 0.014);
    const glLp = ctx.createBiquadFilter(); glLp.type = 'lowpass'; glLp.frequency.value = 2400;
    const gg = ctx.createGain(); env(gg, t, 0.0008, 0.015, 0.015);

    body.connect(bg); bg.connect(out);
    glaze.connect(glLp); glLp.connect(gg); gg.connect(out);
    body.onended = () => {
      try { body.disconnect(); bg.disconnect(); glaze.disconnect(); glLp.disconnect(); gg.disconnect(); out.disconnect(); if (sg) sg.disconnect(); } catch (_) {}
    };
    body.start(t); glaze.start(t);
    body.stop(t + 0.055); glaze.stop(t + 0.026);
  },
  /* Luminous Song-celadon jade-chime / celesta harmonic arpeggio (send: 0.24 into lakeside room) */
  chime() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((fq, i) => {
      const tOff = t + i * 0.088 + (i > 0 ? rand(-0.003, 0.005) : 0);
      const pan = -0.18 + (i / (notes.length - 1)) * 0.36;
      playCeladonBell(fq, tOff, 0.072 + (i === 3 ? 0.010 : 0), 1.38 + i * 0.08, pan, 0.24);
    });
  },
  cookSlice(level = 0.75) {
    if (!ctx) return;
    const lv = finClamp(level, 0.18, 1.4, 0.75);
    const t = ctx.currentTime;
    const air = noiseSrc();
    const airBp = ctx.createBiquadFilter(); airBp.type = 'bandpass'; airBp.Q.value = 1.45;
    airBp.frequency.setValueAtTime(1650 + lv * 520, t);
    airBp.frequency.exponentialRampToValueAtTime(920, t + 0.075);
    const airLp = ctx.createBiquadFilter(); airLp.type = 'lowpass'; airLp.frequency.value = 4200;
    const airG = ctx.createGain(); env(airG, t, 0.003, 0.030 + lv * 0.028, 0.07);
    const edge = ctx.createOscillator(); edge.type = 'triangle';
    edge.frequency.setValueAtTime(1460 + lv * 260, t);
    edge.frequency.exponentialRampToValueAtTime(820, t + 0.055);
    const edgeG = ctx.createGain(); env(edgeG, t, 0.0015, 0.018 + lv * 0.018, 0.05);
    air.connect(airBp); airBp.connect(airLp); airLp.connect(airG); airG.connect(sfxBus);
    edge.connect(edgeG); edgeG.connect(sfxBus);
    air.start(t); air.stop(t + 0.10);
    edge.start(t); edge.stop(t + 0.08);
  },
  cookSizzle(level = 0.7) {
    if (!ctx) return;
    const lv = finClamp(level, 0.2, 1.5, 0.7);
    const t = ctx.currentTime;
    const s = noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1580 + lv * 260, t);
    bp.frequency.exponentialRampToValueAtTime(960, t + 0.16);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    const g = ctx.createGain(); env(g, t, 0.005, 0.032 + lv * 0.040, 0.14 + lv * 0.05);
    s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + 0.22);
  },
  cookPlate(stars = 4) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const isFive = stars >= 5;
    const top = isFive ? [783.99, 1046.5, 1318.51] : [659.25, 880.0, 1046.5];
    if (isFive) {
      // Warm celadon base root cushion under 5-star dish presentation
      playCeladonBell(523.25, t, 0.032, 1.35, 0, 0.24);
    }
    top.forEach((fq, i) => {
      const tOff = t + i * 0.058 + (i > 0 ? rand(-0.002, 0.004) : 0);
      const pan = (i - 1) * 0.16;
      playCeladonBell(fq, tOff, isFive ? 0.068 : 0.052, isFive ? 1.24 : 0.86, pan, 0.24);
    });
  },
  thud(power = 0.85) {
    if (!ctx) return;
    const p = finClamp(power, 0.05, 1.5, 0.85);
    const t = ctx.currentTime;
    // Quiet, crisp boxwood & washi-paper seal-stamp tap (highpassed >= 230 Hz, zero < 90 Hz boom)
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 230;
    hp.connect(sfxBus);
    const s = noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(1080 + p * 220, t);
    bp.frequency.exponentialRampToValueAtTime(620, t + 0.036);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const nG = ctx.createGain(); env(nG, t, 0.0012, 0.038 * p, 0.038);
    s.connect(bp); bp.connect(lp); lp.connect(nG); nG.connect(hp);
    s.start(t); s.stop(t + 0.065);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(360 + p * 40, t);
    o.frequency.exponentialRampToValueAtTime(225, t + 0.042);
    const wLp = ctx.createBiquadFilter(); wLp.type = 'lowpass'; wLp.frequency.value = 1350;
    const wG = ctx.createGain(); env(wG, t, 0.0015, 0.045 * p, 0.044);
    o.connect(wLp); wLp.connect(wG); wG.connect(hp);
    o.start(t); o.stop(t + 0.07);
  },
  coin() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [1318, 1760].forEach((fq, i) => {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fq;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3000;
      const g = ctx.createGain(); env(g, t + i * 0.07, 0.002, 0.05, 0.25);
      o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.3);
    });
  },
  wrong() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.25);
    const g = ctx.createGain(); env(g, t, 0.005, 0.12, 0.25);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.3);
  },
  boom() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2000, t); f.frequency.exponentialRampToValueAtTime(90, t + 2.2);
    const g = ctx.createGain(); env(g, t, 0.005, 1.0, 2.4);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 2.6);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    const g2 = ctx.createGain(); env(g2, t, 0.003, 0.9, 1.3);
    o.connect(g2); g2.connect(sfxBus); o.start(t); o.stop(t + 1.4);
    setTimeout(() => sfx.splash(1.6), 350);
  },
  /* Tianyuan Deng Gang signature double-handed big-game rod hookset ("猛提大物竿刺鱼"):
     Stage 1: Hollow high-modulus carbon blank air-cleaving whip (150 -> 860 Hz)
     Stage 2: Taut mainline ripping violently up out of the water skin ("呲啪！")
     Stage 3 (heavyHit): Deep 58-95 Hz underwater fish-jaw hydrodynamic lock thud +
              rising taut wind-line onset singing ("嗡——呜——")! */
  hooksetWhip(power = 0.7, heavyHit = false, { skipBlank = false, skipRip = false } = {}) {
    if (!ctx) return;
    const p = finClamp(power, 0.15, 1.5, 0.7);
    const hVal = typeof heavyHit === 'number' ? finClamp(heavyHit, 0, 1.4, 0) : (heavyHit ? 0.92 : 0);
    const t = ctx.currentTime;
    lastWhipAt = t;

    // Stage 1: Hollow high-carbon blank aerodynamic whip (150 -> 860 Hz)
    if (!skipBlank) {
      const sBlank = noiseSrc();
      const bpLo = ctx.createBiquadFilter(); bpLo.type = 'bandpass'; bpLo.Q.value = 0.92;
      bpLo.frequency.setValueAtTime(150, t);
      bpLo.frequency.exponentialRampToValueAtTime(finClamp(490 + p * 220, 320, 820, 620), t + 0.068);
      bpLo.frequency.exponentialRampToValueAtTime(175, t + 0.24);
      const gLo = ctx.createGain();
      env(gLo, t, 0.042, 0.16 + p * 0.18, 0.20);
      sBlank.connect(bpLo); bpLo.connect(gLo); gLo.connect(sfxBus);
      sBlank.start(t); sBlank.stop(t + 0.28);

      const sWhip = noiseSrc();
      const bpHi = ctx.createBiquadFilter(); bpHi.type = 'bandpass'; bpHi.Q.value = 1.38;
      const tW = t + 0.012;
      bpHi.frequency.setValueAtTime(240, tW);
      bpHi.frequency.exponentialRampToValueAtTime(finClamp(680 + p * 260, 520, 1080, 860), tW + 0.058);
      bpHi.frequency.exponentialRampToValueAtTime(310, tW + 0.21);
      const lpHi = ctx.createBiquadFilter(); lpHi.type = 'lowpass'; lpHi.frequency.value = 3800;
      const gHi = ctx.createGain();
      env(gHi, tW, 0.032, 0.075 + p * 0.105, 0.18);
      sWhip.connect(bpHi); bpHi.connect(lpHi); lpHi.connect(gHi); gHi.connect(sfxBus);
      sWhip.start(tW); sWhip.stop(tW + 0.25);
    }

    // Stage 2: Mainline ripping up off the water surface film ("呲啪！" meniscus tear)
    if (!skipRip) {
      const tRip = t + (skipBlank ? 0.006 : 0.036);
      const panR = finClamp(panSmooth * 0.75, -0.85, 0.85, 0);
      const pNode = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pNode) { pNode.pan.value = panR; pNode.connect(fightBus); }
      const destR = pNode || fightBus;

      // Silk meniscus zipper tear (1.4k -> 4.6k Hz upward snap)
      const sRip = noiseSrc();
      const fRip = ctx.createBiquadFilter(); fRip.type = 'bandpass'; fRip.Q.value = 2.75;
      fRip.frequency.setValueAtTime(1420, tRip);
      fRip.frequency.exponentialRampToValueAtTime(finClamp(3450 + p * 1250, 2200, 5100, 4300), tRip + 0.052);
      fRip.frequency.exponentialRampToValueAtTime(1850, tRip + 0.135);
      const lpRip = ctx.createBiquadFilter(); lpRip.type = 'lowpass'; lpRip.frequency.value = 5800;
      const gRip = ctx.createGain();
      env(gRip, tRip, 0.007, 0.068 + p * 0.078, 0.125);
      sRip.connect(fRip); fRip.connect(lpRip); lpRip.connect(gRip); gRip.connect(destR);
      sRip.start(tRip); sRip.stop(tRip + 0.16);

      // Crisp wet surface-film release pop ("啪！")
      const zBuf = T('meniscusZip');
      if (zBuf) {
        play(zBuf, { gain: 0.085 + p * 0.08, rate: 1.18 + p * 0.16, pan: panR, bus: fightBus, at: tRip - t, offset: Math.random() * 1.2 });
      }
      const sPop = noiseSrc();
      const fPop = ctx.createBiquadFilter(); fPop.type = 'bandpass'; fPop.Q.value = 1.65;
      fPop.frequency.setValueAtTime(920, tRip);
      fPop.frequency.exponentialRampToValueAtTime(480, tRip + 0.042);
      const gPop = ctx.createGain();
      env(gPop, tRip, 0.0025, 0.072 + p * 0.065, 0.045);
      sPop.connect(fPop); fPop.connect(gPop); gPop.connect(destR);
      sPop.start(tRip); sPop.stop(tRip + 0.065);

      line.sliceFloor = Math.max(line.sliceFloor || 0, 0.34 + p * 0.22);
      line.sliceHold = Math.max(line.sliceHold || 0, 0.26);
    }

    // Stage 3: Softened jaw-lock water cushion + taut wind-line onset ("嗡——呜——")
    if (hVal > 0.05) {
      const tHit = t + (skipBlank ? 0.022 : 0.072);
      const hk = clamp(hVal, 0.15, 1.35);
      const panH = finClamp(panSmooth * 0.65, -0.8, 0.8, 0);
      const pHit = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pHit) { pHit.pan.value = panH; pHit.connect(fightBus); }
      const destH = pHit || fightBus;

      // Replace the plasticky bucket-thud with a gentler mid-bass water cushion.
      const oThud = ctx.createOscillator(); oThud.type = 'triangle';
      oThud.frequency.setValueAtTime(finClamp(122 - hk * 6, 106, 122, 118), tHit);
      oThud.frequency.exponentialRampToValueAtTime(84, tHit + 0.16 + hk * 0.04);
      const hpThud = ctx.createBiquadFilter(); hpThud.type = 'highpass'; hpThud.frequency.value = 72;
      const lpThud = ctx.createBiquadFilter(); lpThud.type = 'lowpass'; lpThud.frequency.value = 175;
      const gThud = ctx.createGain();
      env(gThud, tHit, 0.008, 0.060 + hk * 0.065, 0.18 + hk * 0.05);
      oThud.connect(hpThud); hpThud.connect(lpThud); lpThud.connect(gThud); gThud.connect(destH);
      oThud.start(tHit); oThud.stop(tHit + 0.27);

      const sWater = noiseSrc();
      const bpWat = ctx.createBiquadFilter(); bpWat.type = 'bandpass'; bpWat.Q.value = 1.32;
      bpWat.frequency.setValueAtTime(112, tHit);
      bpWat.frequency.exponentialRampToValueAtTime(74, tHit + 0.18);
      const lpWat = ctx.createBiquadFilter(); lpWat.type = 'lowpass'; lpWat.frequency.value = 150;
      const gWat = ctx.createGain();
      env(gWat, tHit, 0.007, 0.040 + hk * 0.050, 0.18);
      sWater.connect(bpWat); bpWat.connect(lpWat); lpWat.connect(gWat); gWat.connect(destH);
      sWater.start(tHit); sWater.stop(tHit + 0.24);

      // Taut wind-line & hollow carbon blank onset resonance ("嗡——呜——！")
      const tSing = tHit + 0.024;
      const singDur = 0.38 + hk * 0.24;
      const fStart = finClamp(315 + hk * 35, 310, 420, 335);
      const fPeak = finClamp(435 + hk * 155, 380, 680, 510);

      const oStr1 = ctx.createOscillator(); oStr1.type = 'sine';
      const oStr2 = ctx.createOscillator(); oStr2.type = 'sine';
      oStr1.frequency.setValueAtTime(fStart, tSing);
      oStr1.frequency.exponentialRampToValueAtTime(fPeak, tSing + singDur * 0.45);
      oStr1.frequency.exponentialRampToValueAtTime(fStart * 1.08, tSing + singDur);
      oStr2.frequency.setValueAtTime(fStart * 2, tSing);
      oStr2.frequency.exponentialRampToValueAtTime(fPeak * 2, tSing + singDur * 0.45);
      oStr2.frequency.exponentialRampToValueAtTime(fStart * 2.16, tSing + singDur);

      const gS1 = ctx.createGain();
      const gS2 = ctx.createGain(); gS2.gain.value = 0.26;
      env(gS1, tSing, 0.032, (0.038 + hk * 0.048), singDur);
      oStr1.connect(gS1); oStr2.connect(gS2); gS2.connect(gS1); gS1.connect(destH);
      oStr1.start(tSing); oStr2.start(tSing);
      oStr1.stop(tSing + singDur + 0.05); oStr2.stop(tSing + singDur + 0.05);

      // Prime continuous Aeolian & meniscus channels for seamless handoff into the fight run
      line.aeolianFloor = Math.max(line.aeolianFloor || 0, 0.42 + hk * 0.35);
      line.aeolianHold = Math.max(line.aeolianHold || 0, 0.46);
      line.sliceFloor = Math.max(line.sliceFloor || 0, 0.45 + hk * 0.25);
      line.sliceHold = Math.max(line.sliceHold || 0, 0.38);
    }
  },
  strike(power = 0.7, heavyHit = false) {
    sfx.hooksetWhip(power, heavyHit);
  },
  /* Per-slice caller hook: modulates filter cutoff & gain dynamically with cut velocity & tension
     so slow cuts whisper softly at low cutoff while violent high-tension runs hiss & rip brightly. */
  lineSlice(level = 0.5, speedMs = null, tens01 = null) {
    const vHint = Number.isFinite(speedMs) ? Math.max(0, speedMs) : null;
    const tHint = Number.isFinite(tens01) ? clamp(tens01, 0, 1.2) : null;
    const rawLv = vHint != null
      ? clamp((vHint / 2.2) * (0.42 + 0.58 * (tHint != null ? tHint : 0.55)), 0, 1.35)
      : finClamp(level, 0, 1.35, 0);
    const lv = finClamp(Math.max(fin(level, 0) * 0.85, rawLv), 0, 1.35, 0);
    if (!ctx || lv < 0.03) return;
    line.sliceFloor = Math.max(line.sliceFloor || 0, Math.min(1.05, lv * 0.58));
    line.sliceHold = lv > 0.55 ? 0.38 : 0.24;
    const now = ctx.currentTime;
    const minGap = lv > 0.72 ? 0.14 : lv > 0.35 ? 0.22 : 0.34;
    if (lv > 0.14 && now - lastSliceAccentAt > minGap) {
      lastSliceAccentAt = now;
      const s = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.Q.value = finClamp(1.35 + lv * 1.35, 1.2, 3.1, 2.0);
      const f0 = lv < 0.35
        ? finClamp(540 + lv * 1650, 480, 1200, 760)
        : finClamp(1150 + lv * 1950, 1100, 4200, 2200);
      const f1 = lv < 0.35
        ? finClamp(780 + lv * 2100, 680, 1650, 1050)
        : finClamp(1750 + lv * 2650, 1600, 5400, 3400);
      bp.frequency.setValueAtTime(f0, now);
      bp.frequency.exponentialRampToValueAtTime(f1, now + 0.085);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = finClamp(1450 + lv * 3600, 1400, 5900, 3800);
      const g = ctx.createGain();
      const pk = lv < 0.35 ? 0.005 + lv * 0.028 : 0.016 + Math.min(1.25, lv) * 0.042;
      env(g, now, 0.016, pk, 0.11 + Math.min(1, lv) * 0.06);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      s.connect(bp); bp.connect(lp); lp.connect(g);
      if (p) { p.pan.value = finClamp(panSmooth, -0.9, 0.9, 0); g.connect(p); p.connect(fightBus); }
      else g.connect(fightBus);
      s.start(now); s.stop(now + 0.22);
    }
  },
  /* Fish porpoising at the surface: wet rounded flank roll */
  porpoise(size = 0.5) {
    const k = finClamp(size, 0.1, 1.4, 0.5);
    play(splashBuf(0.8), { gain: 0.16 + k * 0.22, rate: 0.88, pan: rand(-0.3, 0.3) });
  },
  /* Mass-scaled stereo water entry. Accepts { weightG, pan, kind } (fly/lure/jig).
     Routes through StereoPannerNode with createGain fallback. */
  waterEntry(opts = {}, panHint = null) {
    if (opts != null && typeof opts !== 'object') {
      return sfx.waterEntry({ size: opts, pan: panHint });
    }
    const o = opts || {};
    const weightG = Number.isFinite(o.weightG)
      ? o.weightG
      : (Number.isFinite(o.size) ? o.size * 12 : 8);
    const kind = o.kind || entryBandFromWeightGSlimshi(weightG);
    const pan = finClamp(o.pan != null ? o.pan : panHint, -0.75, 0.75, 0);
    const hz = entryHzFromWeightGSlimshi(weightG);
    diagSlimshi.lastSplashHz = hz;
    diagSlimshi.lastSplashPan = pan;
    if (!ctx) return;
    const t = ctx.currentTime;
    const band = kind === 'fly' || weightG <= 2 ? 'fly' : (kind === 'jig' || kind === 'popper' || kind === 'sea' || weightG >= 20 ? 'jig' : 'lure');
    const panner = makePannerSlimshi(pan);
    if (!panner) return;
    panner.connect(sfxBus);
    trackLiveSlimshi(panner);
    let sg = null;
    const r = room();
    if (r) { sg = ctx.createGain(); sg.gain.value = band === 'fly' ? 0.10 : band === 'jig' ? 0.20 : 0.14; panner.connect(sg); sg.connect(r); }

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, t);
    const q = ctx.createBiquadFilter();
    q.type = 'bandpass';
    q.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const nodes = [osc, q, g, panner];
    if (sg) nodes.push(sg);
    const clear = () => {
      for (const n of nodes) {
        try { n.disconnect(); } catch (_) {}
        untrackLiveSlimshi(n);
      }
    };

    if (band === 'fly') {
      q.Q.value = 11.5;
      osc.frequency.exponentialRampToValueAtTime(Math.min(1380, hz * 1.18), t + 0.028);
      env(g, t, 0.0018, 0.042, 0.055);
      osc.connect(q); q.connect(g); g.connect(panner);
      const air = noiseSrc();
      const airBp = ctx.createBiquadFilter(); airBp.type = 'highpass'; airBp.frequency.value = 1800; airBp.Q.value = 0.7;
      const airG = ctx.createGain();
      env(airG, t + 0.004, 0.002, 0.016, 0.048);
      air.connect(airBp); airBp.connect(airG); airG.connect(panner);
      nodes.push(air, airBp, airG);
      trackLiveSlimshi(air); trackLiveSlimshi(osc);
      air.onended = clear;
      air.start(t); air.stop(t + 0.08);
      osc.start(t); osc.stop(t + 0.09);
      playLiquidCavity(t + 0.003, hz, 1.22, 0.028, 0.018, pan, 0.10);
      return;
    }

    if (band === 'lure') {
      q.Q.value = 2.4;
      osc.frequency.exponentialRampToValueAtTime(Math.max(220, hz * 0.72), t + 0.055);
      env(g, t, 0.0024, 0.058, 0.078);
      osc.connect(q); q.connect(g); g.connect(panner);
      trackLiveSlimshi(osc);
      osc.onended = clear;
      osc.start(t); osc.stop(t + 0.12);
      playLiquidCavity(t + 0.006, hz, 1.38, 0.038, 0.032, pan, 0.14);
      playLiquidCavity(t + 0.028, Math.min(860, hz * 1.45), 1.28, 0.024, 0.012, pan + rand(-0.04, 0.04), 0.10);
      play(plopBuf(0.4), { gain: 0.10, rate: finClamp(1.12 - weightG * 0.018, 0.82, 1.18, 1), pan, send: 0.10 });
      return;
    }

    q.Q.value = 1.15;
    osc.frequency.exponentialRampToValueAtTime(Math.max(92, hz * 0.62), t + 0.12);
    env(g, t, 0.004, 0.072, 0.16);
    osc.connect(q); q.connect(g); g.connect(panner);
    const foam = noiseSrc();
    const foamBp = ctx.createBiquadFilter(); foamBp.type = 'bandpass'; foamBp.frequency.value = 920; foamBp.Q.value = 0.72;
    const foamLp = ctx.createBiquadFilter(); foamLp.type = 'lowpass'; foamLp.frequency.value = 2400;
    const foamG = ctx.createGain();
    env(foamG, t + 0.012, 0.008, 0.055, 0.18);
    foam.connect(foamBp); foamBp.connect(foamLp); foamLp.connect(foamG); foamG.connect(panner);
    nodes.push(foam, foamBp, foamLp, foamG);
    trackLiveSlimshi(osc); trackLiveSlimshi(foam);
    foam.onended = clear;
    osc.start(t); osc.stop(t + 0.22);
    foam.start(t); foam.stop(t + 0.28);
    playLiquidCavity(t + 0.008, hz, 1.22, 0.052, 0.048, pan * 0.7, 0.18);
    play(splashBuf(1.1), { gain: 0.16, rate: finClamp(0.92 - Math.min(80, weightG) * 0.003, 0.62, 0.98, 0.82), pan, send: 0.16 });
  },
  /* Subtle jade/bamboo Omni-Navigator chime: <= 65 ms, never loud. */
  navTick() {
    diagSlimshi.navTicks = (diagSlimshi.navTicks || 0) + 1;
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = 1 + rand(-0.012, 0.012);
    const out = makePannerSlimshi(rand(-0.08, 0.08));
    if (!out) return;
    out.connect(sfxBus);
    trackLiveSlimshi(out);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(628 * p, t);
    o.frequency.exponentialRampToValueAtTime(412 * p, t + 0.048);
    const g = ctx.createGain();
    env(g, t, 0.0012, 0.028, 0.048);
    const glaze = ctx.createOscillator(); glaze.type = 'sine';
    glaze.frequency.setValueAtTime(1248 * p, t);
    const gg = ctx.createGain();
    env(gg, t, 0.0008, 0.008, 0.022);
    o.connect(g); g.connect(out);
    glaze.connect(gg); gg.connect(out);
    const nodes = [o, g, glaze, gg, out];
    trackLiveSlimshi(o);
    o.onended = () => {
      for (const n of nodes) {
        try { n.disconnect(); } catch (_) {}
        untrackLiveSlimshi(n);
      }
    };
    o.start(t); glaze.start(t);
    o.stop(t + 0.062); glaze.stop(t + 0.032);
  },
  /* Reel-class drag clicker: spinning titanium ping / baitcast micro-click / sea drum brass ratchet. */
  dragClicker(kind = 'spin', gain = 0.05) {
    const k = kind === 'baitcast' || kind === 'bait' ? 'bait'
      : (kind === 'sea' || kind === 'drum' || kind === 'conv' ? 'conv' : 'spin');
    const prev = rig.reel;
    rig.reel = k;
    pawl(finClamp(gain, 0.008, 0.2, 0.05), rand(-0.08, 0.08), 0, k === 'conv' ? 1 : 0, k === 'bait' ? 0.22 : 0.48);
    rig.reel = prev;
  },
  setFightTension(t) { setFightTensionSlimshi(t); },
  setAdMuted(on) { setAdAudioMute(!!on); },
  get _diagSlimshi() { return diagSlimshi; }
};

/* ---------- continuous sounds: reel, drag, line, rod, heart ----------
   Each channel is a small persistent WebAudio graph faded smoothly via setTargetAtTime. */

const cont = { reel: 0, gear: 3, drag: 0, creak: 0, cut: 0, sing: 0, heart: 0 };
const line = {
  pan: 0, v: 0, d: 0.26, tens: 0.5, loadKg: 0, modeId: 'tai',
  hasTens: false, hasLoad: false, hasMode: false,
  sliceFloor: 0, sliceHold: 0, aeolianFloor: 0, aeolianHold: 0
};
const fight = { on: false, paid: 0, tension: 0, lineKg: 1, near: 0, t: 0, behaviour: null, kg: 0 };
const rig = { reel: 'spin', size: 1, line: 'braid' };
let liveModeId = 'tai', lastWhipAt = -10, lastStrikeBusAt = -10, lastSliceAccentAt = -10;
let fightLoadSlimshi = null;
let fightLoadWantSlimshi = 0;
let fightLoadGenSlimshi = 0;
let fightCreakAtSlimshi = -10;
const FIGHT_LOAD_TOKEN = { k: 'fightLoad' };

function disposeFightLoadSlimshi() {
  const fl = fightLoadSlimshi;
  fightLoadSlimshi = null;
  fightLoadWantSlimshi = 0;
  diagSlimshi.activeFightGain = 0;
  liveNodeSetSlimshi.delete(FIGHT_LOAD_TOKEN);
  syncLiveCountSlimshi();
  if (!fl) return;
  try { fl.src.stop(); } catch (_) {}
  try { fl.o.stop(); } catch (_) {}
  for (const n of fl.nodes) {
    try { n.disconnect(); } catch (_) {}
    untrackLiveSlimshi(n);
  }
}

function killFightLoadSlimshi(ms = 80) {
  fightLoadWantSlimshi = 0;
  diagSlimshi.activeFightGain = 0;
  liveNodeSetSlimshi.delete(FIGHT_LOAD_TOKEN);
  syncLiveCountSlimshi();
  if (!ctx || !fightLoadSlimshi) return;
  const now = ctx.currentTime;
  const cur = finClamp(fightLoadSlimshi.outG.gain.value, 0, 1, 0);
  fightLoadSlimshi.outG.gain.cancelScheduledValues(now);
  fightLoadSlimshi.outG.gain.setValueAtTime(Math.max(0.0001, cur), now);
  fightLoadSlimshi.outG.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.016, (ms || 80) / 1000));
  const token = ++fightLoadGenSlimshi;
  setTimeout(() => {
    if (token !== fightLoadGenSlimshi) return;
    if (fightLoadWantSlimshi <= 0) disposeFightLoadSlimshi();
  }, Math.max(80, ms || 80) + 16);
}

function ensureFightLoadSlimshi() {
  if (fightLoadSlimshi || !ctx) return fightLoadSlimshi;
  const outG = ctx.createGain(); outG.gain.value = 0.0001; outG.connect(fightBus);
  const src = noiseSrc();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 7.2;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1350; lp.Q.value = 0.6;
  const humG = ctx.createGain(); humG.gain.value = 0.52;
  src.connect(bp); bp.connect(lp); lp.connect(humG); humG.connect(outG);
  src.start();
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 196;
  const oG = ctx.createGain(); oG.gain.value = 0.20;
  o.connect(oG); oG.connect(outG);
  o.start();
  const nodes = [src, bp, lp, humG, o, oG, outG];
  for (const n of nodes) trackLiveSlimshi(n);
  fightLoadSlimshi = { outG, src, bp, o, oG, nodes };
  return fightLoadSlimshi;
}

function setFightTensionSlimshi(tRaw) {
  const t = clamp(fin(tRaw, 0), 0, 1.2);
  if (adMuteDepth > 0 || !enabled || t < 0.55) {
    killFightLoadSlimshi(80);
    return;
  }
  if (typeof window !== 'undefined' && window.__fida && window.__fida.ui && window.__fida.ui.modalOpen) {
    killFightLoadSlimshi(80);
    return;
  }
  const fl = ensureFightLoadSlimshi();
  if (!fl || !ctx) return;
  fightLoadWantSlimshi = t;
  fightLoadGenSlimshi++;
  const now = ctx.currentTime;
  const target = t > 0.68 ? 0.026 + (t - 0.68) * 0.055 : 0.010 + (t - 0.55) * 0.09;
  fl.outG.gain.cancelScheduledValues(now);
  fl.outG.gain.setValueAtTime(Math.max(0.0001, fin(fl.outG.gain.value, 0.0001)), now);
  fl.outG.gain.linearRampToValueAtTime(posGain(target, 0.0002), now + 0.11);
  safeTarget(fl.bp.frequency, 340 + t * 300, now, 0.08, 420);
  safeTarget(fl.o.frequency, 168 + t * 92, now, 0.08, 196);
  diagSlimshi.activeFightGain = target;
  liveNodeSetSlimshi.add(FIGHT_LOAD_TOKEN);
  syncLiveCountSlimshi();
}
let vBad = 0, paidPrev = 0, payRate = 0, vSmooth = 0, panSmooth = 0, panPrev = 0;
let excite = 0, creakT = 0, duckCur = 1, sliceMix = 0, aeolianMix = 0;
let headshakePulse = 0, headshakeBurst = 0, reversalDip = 0, panRatePrev = 0, panDirPrev = 0;
const nodes = {};

export function setLineState(pan, speed, diamMm = 0.26, tension = 0.5, loadKg = 0, modeId = 'tai') {
  if (tap) tap('line', [pan, speed, diamMm, tension, loadKg, modeId]);
  line.pan = finClamp(pan, -1, 1, 0);
  line.v = Math.max(0, fin(speed, 0));
  if (diamMm != null && Number.isFinite(diamMm) && diamMm > 0) line.d = clamp(diamMm, 0.06, 2.0);
  if (arguments.length >= 4 && tension != null && Number.isFinite(tension)) {
    line.tens = clamp(tension, 0, 1.25);
    line.hasTens = true;
  } else {
    line.hasTens = false;
  }
  if (arguments.length >= 5 && loadKg != null && Number.isFinite(loadKg)) {
    line.loadKg = Math.max(0, loadKg);
    line.hasLoad = true;
  } else {
    line.hasLoad = false;
  }
  if (arguments.length >= 6 && typeof modeId === 'string' && modeId) {
    line.modeId = modeId;
    line.hasMode = true;
  } else {
    line.hasMode = false;
  }
}

export function setRig(reel, size = 1, lineKind = 'braid') {
  rig.reel = RIGS[reel] ? reel : 'spin';
  rig.size = finClamp(size, 0.4, 4, 1);
  rig.line = LINEKIND[lineKind] ? lineKind : 'braid';
}

export function setFightState(st) {
  if (!st) {
    const wasOn = fight.on;
    fight.on = false;
    fight.behaviour = null;
    if (wasOn) setFightTensionSlimshi(0);
    return;
  }
  fight.on = true;
  Object.assign(fight, st);
  fight.paid = Math.max(0, fin(fight.paid, 0));
  fight.tension = Math.max(0, fin(fight.tension, 0));
  fight.lineKg = Math.max(0.1, fin(fight.lineKg, 1));
  fight.near = finClamp(fight.near, 0, 1, 0);
  fight.t = Math.max(0, fin(fight.t, 0));
  fight.kg = Math.max(0, fin(fight.kg, 0));
  fight.behaviour = typeof fight.behaviour === 'string' ? fight.behaviour : null;
  const t01 = clamp(fight.tension / Math.max(0.15, fight.lineKg), 0, 1.15);
  setFightTensionSlimshi(t01);
}

export function setContinuous(o = {}) {
  if (tap) tap('cont', o);
  cont.reel = Math.max(0, fin(o.reel, 0));
  cont.drag = Math.max(0, fin(o.drag, 0));
  cont.creak = Math.max(0, fin(o.creak, 0));
  cont.cut = Math.max(0, fin(o.cut, 0));
  cont.sing = o.sing != null ? Math.max(0, fin(o.sing, cont.creak)) : cont.creak;
  cont.heart = finClamp(o.heart, 0, 1.5, 0);
  if (o.gear && Number.isFinite(o.gear)) cont.gear = clamp(Math.round(o.gear), 1, 5);
}

function fadeNode(name, gainNode, target, tc = 0.05) {
  if (!ctx || !gainNode) return;
  safeTarget(gainNode.gain, Math.max(0, fin(target, 0)), ctx.currentTime, tc);
}

function ensure(name, build) {
  if (!nodes[name]) nodes[name] = build();
  return nodes[name];
}

function buildReelNode() {
  const src = ctx.createBufferSource(); src.buffer = tex.reel || T('reel') || noise(); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 235; f.Q.value = 0.6;
  const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 690; body.Q.value = 1.2; body.gain.value = 1.8;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1280; lp.Q.value = 0.55;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(body); body.connect(lp); lp.connect(g); g.connect(fightBus); src.start();
  return { src, f, body, lp, g, idle: true };
}

function buildDragNode() {
  const mk = (bufName, heavyMode) => {
    const src = ctx.createBufferSource(); src.buffer = tex[bufName] || T(bufName) || noise(); src.loop = true;
    // 3-partial inharmonic titanium/duralumin spool-bell resonator bank (1 : 2.72 : 4.65 shell ratios)
    const fCup = heavyMode ? 1180 : 1960;
    const nyq = Math.min(9600, ctx.sampleRate * 0.42);
    const bell1 = ctx.createBiquadFilter();
    bell1.type = 'peaking';
    bell1.frequency.value = fCup;
    bell1.Q.value = heavyMode ? 1.65 : 2.1;
    bell1.gain.value = heavyMode ? 1.6 : 1.45;

    const bell2 = ctx.createBiquadFilter();
    bell2.type = 'peaking';
    bell2.frequency.value = Math.min(nyq, fCup * 2.72);
    bell2.Q.value = heavyMode ? 1.85 : 2.35;
    bell2.gain.value = heavyMode ? 1.15 : 1.05;

    const bell3 = ctx.createBiquadFilter();
    bell3.type = 'peaking';
    bell3.frequency.value = Math.min(nyq, fCup * 4.65);
    bell3.Q.value = 2.0;
    bell3.gain.value = heavyMode ? 0.55 : 0.48;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = heavyMode ? 6100 : 7600;
    lp.Q.value = 0.52;

    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bell1); bell1.connect(bell2); bell2.connect(bell3); bell3.connect(lp); lp.connect(g); g.connect(fightBus);
    src.start();
    return { src, bell1, bell2, bell3, lp, g };
  };
  return { loops: { 0: mk('dragLoop', 0), 1: mk('dragLoopH', 1) }, k: 0, idle: true };
}

function buildRaspNode() {
  const braidSrc = ctx.createBufferSource(); braidSrc.buffer = tex.sicBraid || tex.fizz || T('sicBraid') || T('fizz') || noise(); braidSrc.loop = true;
  const monoSrc = ctx.createBufferSource(); monoSrc.buffer = tex.fizz || T('fizz') || noise(); monoSrc.loop = true;
  const gBraid = ctx.createGain(); gBraid.gain.value = 0;
  const gMono = ctx.createGain(); gMono.gain.value = 0;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.35; bp.frequency.value = 2350;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4300; lp.Q.value = 0.58;
  const g = ctx.createGain(); g.gain.value = 0;
  braidSrc.connect(gBraid); monoSrc.connect(gMono);
  gBraid.connect(bp); gMono.connect(bp);
  bp.connect(lp); lp.connect(g); g.connect(fightBus);
  braidSrc.start(); monoSrc.start(0, 0.7);
  return { braidSrc, monoSrc, gBraid, gMono, bp, lp, g, idle: true };
}

function buildGroanNode() {
  const src = ctx.createBufferSource(); src.buffer = tex.groan || T('groan') || noise(); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 760; bp.Q.value = 0.65;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(bp); bp.connect(g); g.connect(fightBus); src.start();
  return { src, bp, g, idle: true };
}

function buildCutNode() {
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  pan.connect(fightBus);
  const outG = ctx.createGain(); outG.gain.value = 0; outG.connect(pan);

  // Material-matched broadband hydrodynamic beds
  const mixBed = ctx.createGain(); mixBed.gain.value = 1;
  const beds = {};
  for (const k of Object.keys(LINEKIND)) {
    const L0 = LINEKIND[k];
    const src = ctx.createBufferSource(); src.buffer = tex[L0.tex] || T(L0.tex) || noise(); src.loop = true;
    const gg = ctx.createGain(); gg.gain.value = 0;
    src.connect(gg); gg.connect(mixBed); src.start();
    beds[k] = { src, g: gg };
  }
  // Sub-layer 1A: Hydrodynamic wake cleavage core (195 Hz -> 1150 Hz)
  const whooshBP = ctx.createBiquadFilter();
  whooshBP.type = 'bandpass'; whooshBP.frequency.value = 260; whooshBP.Q.value = 0.82;
  const whooshG = ctx.createGain(); whooshG.gain.value = 0;
  mixBed.connect(whooshBP); whooshBP.connect(whooshG); whooshG.connect(outG);

  // Sub-layer 1B: Companion low-mid water-mass weight (115-720 Hz)
  const bodySrc = ctx.createBufferSource(); bodySrc.buffer = tex.wash || T('wash') || noise(); bodySrc.loop = true;
  const bodyHP = ctx.createBiquadFilter(); bodyHP.type = 'highpass'; bodyHP.frequency.value = 115; bodyHP.Q.value = 0.65;
  const bodyLP = ctx.createBiquadFilter(); bodyLP.type = 'lowpass'; bodyLP.frequency.value = 460; bodyLP.Q.value = 0.68;
  const bodyG = ctx.createGain(); bodyG.gain.value = 0;
  bodySrc.connect(bodyHP); bodyHP.connect(bodyLP); bodyLP.connect(bodyG); bodyG.connect(outG);
  bodySrc.start();

  // Layer 1 · Meniscus Cavitation Dual-Formant Silk Slice (460 Hz whisper -> 5.4k Hz rip)
  const silkSrc = ctx.createBufferSource(); silkSrc.buffer = tex.fizz || T('fizz') || noise(); silkSrc.loop = true;
  const sliceF1 = ctx.createBiquadFilter(); sliceF1.type = 'bandpass'; sliceF1.frequency.value = 1580; sliceF1.Q.value = 2.65;
  const sliceF2 = ctx.createBiquadFilter(); sliceF2.type = 'bandpass'; sliceF2.frequency.value = 2750; sliceF2.Q.value = 2.35;
  const sliceG1 = ctx.createGain(); sliceG1.gain.value = 0.68;
  const sliceG2 = ctx.createGain(); sliceG2.gain.value = 0.46;
  const silkLP = ctx.createBiquadFilter(); silkLP.type = 'lowpass'; silkLP.frequency.value = 5900; silkLP.Q.value = 0.55;
  const silkG = ctx.createGain(); silkG.gain.value = 0;
  silkSrc.connect(sliceF1); sliceF1.connect(sliceG1); sliceG1.connect(silkLP);
  silkSrc.connect(sliceF2); sliceF2.connect(sliceG2); sliceG2.connect(silkLP);
  silkLP.connect(silkG); silkG.connect(outG);
  silkSrc.start(0, 0.9);

  // Layer 1 · Meniscus Micro-Bubble Zipper Texture ("哗啦——呲啦", 650-1900 Hz)
  const zipSrc = ctx.createBufferSource(); zipSrc.buffer = tex.meniscusZip || tex.fizz || T('meniscusZip') || T('fizz') || noise(); zipSrc.loop = true;
  const zipBP = ctx.createBiquadFilter(); zipBP.type = 'bandpass'; zipBP.frequency.value = 980; zipBP.Q.value = 1.42;
  const zipLP = ctx.createBiquadFilter(); zipLP.type = 'lowpass'; zipLP.frequency.value = 2350; zipLP.Q.value = 0.6;
  const zipG = ctx.createGain(); zipG.gain.value = 0;
  zipSrc.connect(zipBP); zipBP.connect(zipLP); zipLP.connect(zipG); zipG.connect(outG);
  zipSrc.start(0, 0.4);

  return { pan, outG, beds, whooshBP, whooshG, bodyLP, bodyG, sliceF1, sliceF2, silkLP, silkG, zipSrc, zipBP, zipG, idle: true };
}

function buildAeolianNode() {
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  pan.connect(fightBus);
  const outG = ctx.createGain(); outG.gain.value = 0; outG.connect(pan);
  // Warm rolloff so upper harmonics stay silky wind-whistle, NEVER harsh electronic alarm
  const toneLP = ctx.createBiquadFilter(); toneLP.type = 'lowpass'; toneLP.frequency.value = 2450; toneLP.Q.value = 0.62;
  toneLP.connect(outG);

  // 1) Aero-dipole vortex-shedding wind core (high-Q airflow resonances at f0 & 2*f0)
  const airSrc = noiseSrc();
  const vor1 = ctx.createBiquadFilter(); vor1.type = 'bandpass'; vor1.frequency.value = 460; vor1.Q.value = 11.2;
  const vor2 = ctx.createBiquadFilter(); vor2.type = 'bandpass'; vor2.frequency.value = 920; vor2.Q.value = 8.6;
  const gVor1 = ctx.createGain(); gVor1.gain.value = 0.78;
  const gVor2 = ctx.createGain(); gVor2.gain.value = 0.36;
  airSrc.connect(vor1); vor1.connect(gVor1); gVor1.connect(toneLP);
  airSrc.connect(vor2); vor2.connect(gVor2); gVor2.connect(toneLP);
  airSrc.start();

  // 2) Coupled taut nylon/fluoro/PE string singing harmonics ("呜——嗡——咻——")
  const oscSub = ctx.createOscillator(); oscSub.type = 'sine'; oscSub.frequency.value = 220; // hollow carbon pole 0.5x coupling
  const osc1 = ctx.createOscillator(); osc1.type = 'sine'; osc1.frequency.value = 440;       // Strouhal-string fundamental
  const osc2 = ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = 880;       // soft even 2nd harmonic
  const osc3 = ctx.createOscillator(); osc3.type = 'triangle'; osc3.frequency.value = 1320;  // delicate odd 3rd sheen

  const gSub = ctx.createGain(); gSub.gain.value = 0.25;
  const g1 = ctx.createGain(); g1.gain.value = 0.52;
  const g2 = ctx.createGain(); g2.gain.value = 0.21;
  const g3 = ctx.createGain(); g3.gain.value = 0.065;

  // 3) Natural Kármán stall-flutter dual-LFO micro-vibrato & dipole shimmer
  const vib1 = ctx.createOscillator(); vib1.type = 'sine'; vib1.frequency.value = 5.35;
  const vib2 = ctx.createOscillator(); vib2.type = 'sine'; vib2.frequency.value = 8.15;
  const vibDepth1 = ctx.createGain(); vibDepth1.gain.value = 3.6;
  const vibDepth2 = ctx.createGain(); vibDepth2.gain.value = 2.1;
  const vibDepth2x = ctx.createGain(); vibDepth2x.gain.value = 6.8;

  vib1.connect(vibDepth1); vib2.connect(vibDepth2);
  vibDepth1.connect(osc1.frequency); vibDepth2.connect(osc1.frequency);
  vibDepth1.connect(vor1.frequency);
  vib1.connect(vibDepth2x); vibDepth2x.connect(osc2.frequency);

  oscSub.connect(gSub); gSub.connect(toneLP);
  osc1.connect(g1); g1.connect(toneLP);
  osc2.connect(g2); g2.connect(toneLP);
  osc3.connect(g3); g3.connect(toneLP);

  oscSub.start(); osc1.start(); osc2.start(); osc3.start();
  vib1.start(); vib2.start();

  return { pan, outG, toneLP, vor1, vor2, oscSub, osc1, osc2, osc3, gSub, vibDepth1, vibDepth2, vibDepth2x, fCur: 420, idle: true };
}

function buildSingNode() {
  const src = noiseSrc();
  const fMandrel = ctx.createBiquadFilter(); fMandrel.type = 'bandpass'; fMandrel.Q.value = 1.18; fMandrel.frequency.value = 195;
  const gMandrel = ctx.createGain(); gMandrel.gain.value = 0.52;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.05; f.frequency.value = 320;
  const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 0.88; f2.frequency.value = 920;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2100;
  const g = ctx.createGain(); g.gain.value = 0;
  const g2 = ctx.createGain(); g2.gain.value = 0.30;
  src.connect(fMandrel); fMandrel.connect(gMandrel); gMandrel.connect(g);
  src.connect(f); f.connect(g);
  src.connect(f2); f2.connect(lp); lp.connect(g2); g2.connect(g);
  g.connect(fightBus);
  src.start();
  return { fMandrel, f, f2, g };
}

function buildBedNode() {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.5;
  lp.connect(tensionBus);
  const g = ctx.createGain(); g.gain.value = 1; g.connect(lp);
  const voices = [[55, 0.22], [82.5, 0.12], [110, 0.07], [164.8, 0.03]].map(([f, a]) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const og = ctx.createGain(); og.gain.value = a;
    o.connect(og); og.connect(g); o.start();
    return { o, og, base: f };
  });
  const br = noiseSrc(); const brF = ctx.createBiquadFilter(); brF.type = 'bandpass'; brF.frequency.value = 420; brF.Q.value = 0.8;
  const brG = ctx.createGain(); brG.gain.value = 0.18; br.connect(brF); brF.connect(brG); brG.connect(g); br.start();
  return { g, voices };
}

/* Pre-warm at most 1 fight continuous WebAudio graph per calm/idle frame at gain = 0
   once its worker-synthesised AudioBuffers have arrived. */
function warmNextFightGraph() {
  if (!ctx || fight.on || (ctx.currentTime - Math.max(lastWhipAt, lastStrikeBusAt)) < 0.45) return false;
  if (!nodes.drag && tex.dragLoop && tex.dragLoopH) { ensure('drag', buildDragNode); return true; }
  if (!nodes.rasp && tex.sicBraid && tex.fizz) { ensure('rasp', buildRaspNode); return true; }
  if (!nodes.groan && tex.groan) { ensure('groan', buildGroanNode); return true; }
  if (!nodes.cut && tex.rip && tex.ripFluoro && tex.ripMono && tex.ripFly && tex.wash && tex.fizz && tex.meniscusZip) { ensure('cut', buildCutNode); return true; }
  if (!nodes.reel && tex.reel) { ensure('reel', buildReelNode); return true; }
  if (!nodes.aeolian) { ensure('aeolian', buildAeolianNode); return true; }
  if (!nodes.sing) { ensure('sing', buildSingNode); return true; }
  if (!nodes.bed) { ensure('bed', buildBedNode); return true; }
  return false;
}

export function fightGraphWarmStatus() {
  const keys = ['drag', 'rasp', 'groan', 'cut', 'reel', 'aeolian', 'sing', 'bed'];
  const warmed = keys.filter((k) => !!nodes[k]);
  return { ready: warmed.length === keys.length, warmedCount: warmed.length, total: keys.length, warmed };
}

function smooth01(v) {
  const x = clamp(v, 0, 1);
  return x * x * (3 - 2 * x);
}

function meniscusPitchHz(speed) {
  const v = Math.max(0, speed);
  if (v <= 0.65) return 520 + smooth01((v - 0.18) / 0.47) * 630;
  if (v <= 1.8) return 1200 + smooth01((v - 0.65) / 1.15) * 1650;
  return 2900 + smooth01((v - 1.8) / 3.7) * 2900;
}

function aeolianPitchHz(speed) {
  const v = Math.max(0, speed);
  if (v <= 0.65) return 0;
  if (v <= 1.8) return 260 + smooth01((v - 0.65) / 1.15) * 320;
  return 600 + smooth01((v - 1.8) / 3.7) * 720;
}

export function fightMix() {
  return { pay: payRate, excite, duck: duckCur, slice: sliceMix, aeolian: aeolianMix };
}

/* Precision CNC Shimano Stella / Daiwa Exist discrete metallic drag pawl click:
   Synthesizes leaf-spring gear contact + inharmonic titanium-cup spool-skirt shell overtones
   (exact 1 : 2.72 : 4.65 flexural ring ratios) with fast crisp damping and stereo micro-width. */
let pawlStereoFlip = 1;
export function pawl(gain = 0.06, pan = 0, at = 0, heavy = 0, vel = 0.42) {
  if (!ctx) return;
  const gVal = finClamp(gain, 0, 0.8, 0.06);
  if (gVal < 0.0008) return;
  const pVal = finClamp(pan, -1, 1, 0);
  const atOff = Math.max(0, fin(at, 0));
  const v = finClamp(vel, 0, 1.2, 0.42);
  const n = (Math.random() * 3) | 0;
  pawlStereoFlip = -pawlStereoFlip;
  const microW = pawlStereoFlip * (heavy ? 0.048 : 0.065);
  // Subtle lakeside micro-reverb when clicks are discrete and well-separated
  const roomSend = (heavy ? 0.055 : 0.085) * clamp(1.12 - v * 0.62, 0.22, 1);
  play(T((heavy ? 'pawlH' : 'pawl') + (n ? n : '')), {
    gain: gVal * 0.88,
    bus: fightBus,
    rate: rand(0.96, 1.05) * (0.97 + v * 0.08),
    pan: finClamp(pVal - microW * 0.5, -0.96, 0.96, pVal),
    at: atOff,
    send: roomSend
  });

  const t0 = ctx.currentTime + atOff;
  const jit = rand(0.978, 1.024);
  const pLo = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const pHi = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (pLo) { pLo.pan.value = finClamp(pVal - microW, -0.96, 0.96, pVal); pLo.connect(fightBus); }
  if (pHi) { pHi.pan.value = finClamp(pVal + microW, -0.96, 0.96, pVal); pHi.connect(fightBus); }
  const destLo = pLo || fightBus;
  const destHi = pHi || fightBus;

  // 1) Crisp spring-blade tooth snap (filtered velvet transient, lowpassed to prevent piercing)
  const s = noiseSrc();
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = (heavy ? 2050 : 3680) * jit * (0.94 + v * 0.12);
  bp.Q.value = heavy ? 2.2 : 2.75;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.value = heavy ? 5800 : 7800;
  const sg = ctx.createGain();
  env(sg, t0, 0.0006, gVal * (heavy ? 0.30 : 0.25), heavy ? 0.010 : 0.0075);
  s.connect(bp); bp.connect(lp); lp.connect(sg); sg.connect(destLo);
  s.onended = () => { try { s.disconnect(); bp.disconnect(); lp.disconnect(); sg.disconnect(); } catch (_) {} };
  s.start(t0); s.stop(t0 + 0.024);

  // 2) Inharmonic spool-skirt flexural shell: spinning titanium ping, baitcast micro-click,
  //    sea/drum deep brass ratchet (1 : 2.72 : 4.65 ring ratios).
  const reelKlass = rig.reel === 'conv' ? 'drum' : rig.reel === 'bait' ? 'bait' : 'spin';
  const fCupBase = reelKlass === 'drum' ? 780 : reelKlass === 'bait' ? 1460 : (heavy ? 1180 : 1960);
  const fCup = fCupBase * jit * (0.985 + v * 0.038);
  const nyqCap = ctx.sampleRate * 0.43;
  const modes = [
    [fCup,        heavy ? 0.21 : 0.19, heavy ? 0.020 : 0.025, destLo],
    [fCup * 2.72, heavy ? 0.14 : 0.135, heavy ? 0.011 : 0.0135, destHi],
    [fCup * 4.65, heavy ? 0.055 : 0.058, heavy ? 0.0052 : 0.0065, destHi]
  ];
  const ringScale = clamp(1.10 - v * 0.34, 0.62, 1.10);
  for (let i = 0; i < modes.length; i++) {
    const [fq, relG, dec, dst] = modes[i];
    if (fq > nyqCap) continue;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(fq, t0);
    const mg = ctx.createGain();
    const dUse = dec * ringScale;
    env(mg, t0, 0.0005, gVal * relG * (0.76 + 0.34 * v), dUse);
    o.connect(mg); mg.connect(dst);
    if (i === 0) {
      o.onended = () => {
        try { o.disconnect(); mg.disconnect(); if (pLo) pLo.disconnect(); if (pHi) pHi.disconnect(); } catch (_) {}
      };
    } else {
      o.onended = () => { try { o.disconnect(); mg.disconnect(); } catch (_) {} };
    }
    o.start(t0); o.stop(t0 + dUse + 0.014);
  }
}

export function updateAudio(dtRaw) {
  const dt = finClamp(dtRaw, 0, 0.25, 0.016);
  if (tap) tap('upd', dt);
  if (!ctx) return;
  warmNextFightGraph();
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (typeof window !== 'undefined' && window.__fida && window.__fida.ui && window.__fida.ui.modalOpen && fightLoadWantSlimshi > 0) {
    killFightLoadSlimshi(80);
  }
  if (fightLoadWantSlimshi > 0.68 && now - fightCreakAtSlimshi > 0.28 + Math.random() * 0.42) {
    fightCreakAtSlimshi = now;
    play(T('creak' + ((Math.random() * 3) | 0)), { gain: 0.018 + (fightLoadWantSlimshi - 0.68) * 0.04, rate: rand(0.92, 1.08), bus: fightBus, pan: rand(-0.12, 0.12) });
  }

  /* Line payout speed (m/s) smoothed cleanly across frames */
  if (fight.on) {
    const dp = fight.paid - paidPrev; paidPrev = fight.paid;
    payRate = payRate + (clamp(dp / Math.max(dt, 1e-3), 0, 16) - payRate) * Math.min(1, dt * 7);
  } else {
    paidPrev = fight.paid;
    payRate = payRate * Math.max(0, 1 - dt * 3);
  }

  /* ---- Reel retrieve gear mesh ---- */
  const gearIdx = clamp((cont.gear || 3) - 1, 0, 4);
  const gearMul = [0.45, 0.7, 1, 1.35, 1.75][gearIdx];
  const reelRate = cont.reel * gearMul;
  if (reelRate > 0.03) {
    const r = ensure('reel', buildReelNode);
    r.idle = false;
    safeTarget(r.src.playbackRate, clamp(0.55 + reelRate * 0.9, 0.5, 2.1), now, 0.06, 1);
    safeTarget(r.lp.frequency, clamp(1180 + reelRate * 860, 1150, 2250), now, 0.08, 1350);
    safeTarget(r.g.gain, 0.0028 * Math.min(1, reelRate), now, reelRate > 0.06 ? 0.07 : 0.14);
  } else if (nodes.reel && !nodes.reel.idle) {
    nodes.reel.idle = true;
    safeTarget(nodes.reel.g.gain, 0, now, 0.1);
  }

  /* ---- Multi-Velocity Drag Ratchet + Forged Spool-Bell Singing Resonance + Carbon Washer ----
     Slow payout: crisp discrete spring-pawl clicks with metallic bell ring-out & micro-reflection.
     Medium-fast payout: jittered mechanical tooth cascade.
     High-speed blistering run: continuous 1 : 2.72 : 4.65 Stella titanium-cup / Saltiga dog
     singing resonance with zero electronic buzzsaw or harshness. */
  const geom = RIGS[rig.reel] || RIGS.spin;
  const empty = clamp((fight.paid || 0) / 45, 0, 1);
  const perM = geom.perM / Math.max(0.6, rig.size) * (1 + 0.16 * empty);
  const payoutVel = payRate;
  const toothRate = geom.teeth ? payoutVel * perM : 0;
  const slip = Math.max(payoutVel, (cont.drag || 0) * 0.9);
  const dragVel = clamp(slip / 3.2, 0, 1.15);
  const single = clamp((36 - toothRate) / 16, 0, 1);
  const loopK = clamp((toothRate - 15) / 18, 0, 1);

  if (toothRate > 0.7 && single > 0) {
    dragAcc += dt * toothRate;
    let k = 0;
    while (dragAcc > 1 && k < 6) {
      dragAcc -= 1;
      const jitterAt = 0.006 + (k + rand(0.04, 0.32)) / Math.max(1, toothRate);
      pawl(geom.gain * single * rand(0.90, 1.12), panSmooth * 0.25 + rand(-0.08, 0.08), jitterAt, geom.heavy, dragVel);
      k++;
    }
    dragAcc = Math.min(dragAcc, 1);
  } else {
    dragAcc = Math.max(0, dragAcc - dt);
  }

  if (loopK > 0 || (nodes.drag && !nodes.drag.idle)) {
    const dr = ensure('drag', buildDragNode);
    dr.idle = loopK <= 0;
    const nyq = Math.min(9600, ctx.sampleRate * 0.42);
    for (const h of [0, 1]) {
      const L2 = dr.loops[h], on = h === geom.heavy;
      const baseRate = h ? 54 : 88;
      const fCup = (h ? 1180 : 1960) * (1 + 0.075 * clamp(dragVel, 0, 1));
      safeTarget(L2.src.playbackRate, clamp(toothRate / baseRate, 0.44, 1.82), now, 0.06, 1);
      safeTarget(L2.bell1.frequency, fCup, now, 0.09, h ? 1180 : 1960);
      safeTarget(L2.bell2.frequency, Math.min(nyq, fCup * 2.72), now, 0.09, h ? 3210 : 5331);
      safeTarget(L2.bell3.frequency, Math.min(nyq, fCup * 4.65), now, 0.09, h ? 5487 : Math.min(nyq, 9114));
      safeTarget(L2.lp.frequency, (h ? 6100 : 7600) - 900 * clamp(runT / 9, 0, 1), now, 0.9, h ? 5800 : 7200);
      safeTarget(L2.g.gain, on ? geom.gain * 0.30 * loopK * (0.82 + 0.12 * clamp(dragVel, 0, 1)) : 0, now, loopK > dr.k ? 0.04 : 0.11);
    }
    dr.k = loopK;
  }

  /* Fuji SiC / Torzite ceramic-guide filament silk-sing (8-carrier PE braid & leader glide)
     Active during both drag payout under load AND loaded retrieve through bent blank guides. */
  const guideLoad = fight.on ? clamp(fight.tension / Math.max(0.15, fight.lineKg), 0, 1) : clamp(Math.max(cont.sing, cont.creak, 0.25), 0, 1);
  const guideGlide = Math.max(slip, reelRate * (0.28 + 0.72 * guideLoad) * 0.85);
  if (slip > 0.6 || (nodes.rasp && !nodes.rasp.idle)) {
    const rs = ensure('rasp', buildRaspNode);
    rs.idle = slip <= 0.6;
    const k = clamp(guideGlide / 2.8, 0, 1);
    const isBraid = rig.line === 'braid';
    safeTarget(rs.gBraid.gain, isBraid ? 1 : 0, now, 0.08);
    safeTarget(rs.gMono.gain, isBraid ? 0 : 1, now, 0.08);
    safeTarget(rs.braidSrc.playbackRate, clamp(0.84 + k * 0.56, 0.75, 1.55), now, 0.08, 1);
    const rough = slip > 0.6
      ? (isBraid ? 0.008 : rig.line === 'fluoro' ? 0.0056 : rig.line === 'fly' ? 0.0032 : 0.0045)
      : 0;
    const baseF = isBraid ? 1880 : rig.line === 'fluoro' ? 1480 : 1160;
    safeTarget(rs.bp.frequency, baseF + k * 1850 + guideLoad * 320, now, 0.08, 2200);
    safeTarget(rs.g.gain, rough > 0 ? rough * clamp((slip - 0.6) / 1.8, 0.45, 1) * (0.86 + 0.14 * guideLoad) : 0, now, rough > 0 ? 0.055 : 0.18);
  }

  /* Carbon/felt drag washer stack smooth mechanical resistance under load */
  if (slip > 0.18 || (nodes.groan && !nodes.groan.idle)) {
    const gr = ensure('groan', buildGroanNode);
    gr.idle = slip <= 0.18;
    const k = clamp(slip / 1.6, 0, 1);
    safeTarget(gr.src.playbackRate, 0.72 + k * 0.85, now, 0.12, 1);
    safeTarget(gr.bp.frequency, 520 + k * 1480, now, 0.14, 760);
    safeTarget(gr.g.gain, slip > 0.18 ? Math.min(0.0028, geom.groan * (0.45 + 0.55 * k)) : 0, now, slip > 0.18 ? 0.08 : 0.18);
  }
  runT = slip > 0.25 ? runT + dt : Math.max(0, runT - dt * 0.5);

  /* ---- Soul Piece: Tianyuan Deng Gang Taut-Line Meniscus Cavitation Slice & Aeolian Vortex Whistle ----
     Layer 1 (Meniscus Cavitation Slice — "呲——嘶——哗——！"):
       - Dual silk-ripping narrowband formants sweeping smoothly across 1.4k -> 5.2k Hz with
         velocity, tension, and stereo Doppler micro-shift;
       - Micro-bubble capillary zipper texture (650-1900 Hz) + full-bodied water-wake cleavage foundation.
     Layer 2 (Aeolian Wind-Line String Singing / Kármán Vortex Whistle — "呜——嗡——咻——！！"):
       - Engages when taut (tension > 0.42 or loadKg > 1.2) and slicing fast (speed > 0.35);
       - Coupled Strouhal vortex shedding f_s ≈ 0.195 * v / d & taut nylon/fluoro/PE string mode
         gliding seamlessly across 310 Hz ~ 1180 Hz with aero-dipole wind breath, warm even/odd
         harmonics, hollow carbon blank sub-resonance, and natural stall-flutter micro-vibrato. */
  if (line.sliceHold > 0) line.sliceHold = Math.max(0, line.sliceHold - dt);
  else line.sliceFloor = (line.sliceFloor || 0) * Math.max(0, 1 - dt * 4.2);

  if (line.aeolianHold > 0) line.aeolianHold = Math.max(0, line.aeolianHold - dt);
  else line.aeolianFloor = (line.aeolianFloor || 0) * Math.max(0, 1 - dt * 3.4);

  const vRaw = line.v || 0;
  if (vRaw >= 0 && vRaw < 18) {
    const alpha = vRaw > vSmooth ? Math.min(1, dt * 12) : Math.min(1, dt * 6.8);
    vSmooth = vSmooth + (vRaw - vSmooth) * alpha;
    vBad = 0;
  } else if ((vBad += dt) > 0.08) {
    vSmooth = Math.max(0, vSmooth - dt * 3.2);
    vBad = 0.08;
  }

  panPrev = panSmooth;
  panSmooth = panSmooth + (clamp(line.pan || 0, -0.92, 0.92) - panSmooth) * Math.min(1, dt * 8.5);
  const dPanDt = clamp((panSmooth - panPrev) / Math.max(dt, 1e-3), -5.5, 5.5);
  const accLine = clamp((vSmooth - vPrev) / Math.max(dt, 1e-3), -12, 16);

  // Adaptive fusion of explicit setLineState parameters with live fight state
  const vFromCont = cont.cut > 0.008 ? 0.08 + cont.cut * 2.85 : 0;
  const motionSpeed = Math.max(vSmooth, vFromCont, fight.on ? payRate : 0);
  const vFromSlice = motionSpeed > 0.06 && line.sliceFloor > 0.02 ? 0.14 + line.sliceFloor * 1.55 : 0;
  const effSpeed = Math.max(motionSpeed, vFromSlice);

  const autoTens = fight.on
    ? fight.tension / Math.max(0.15, fight.lineKg)
    : Math.max(cont.sing, cont.creak, cont.cut * 0.72, line.sliceFloor * 0.85, effSpeed > 0.10 ? 0.22 + effSpeed * 0.14 : 0);
  const effTension = clamp(line.hasTens ? Math.max(line.tens, fight.on ? autoTens * 0.85 : 0) : autoTens, 0, 1.15);
  const effLoadKg = line.hasLoad ? line.loadKg : (fight.on ? fight.tension : effTension * 1.6);
  const effMode = line.hasMode ? line.modeId : (liveModeId || (rig.reel === 'none' ? 'tai' : 'lure'));
  const diamMm = clamp(line.d || 0.26, 0.08, 1.6);
  const behaviour = typeof fight.behaviour === 'string' ? fight.behaviour.toLowerCase() : '';
  const absPanRate = Math.abs(dPanDt);
  const panDir = absPanRate > 0.24 ? (dPanDt > 0 ? 1 : -1) : 0;
  const reversed = panDir && panDirPrev && panDir !== panDirPrev && absPanRate > 0.72 && Math.abs(panRatePrev) > 0.55;
  if (panDir) panDirPrev = panDir;
  if (reversed) {
    headshakePulse = Math.max(headshakePulse, 0.72 + 0.18 * clamp(absPanRate / 3.0, 0, 1));
    reversalDip = 1;
  }
  headshakePulse = Math.max(0, headshakePulse - dt * 4.8);
  reversalDip = Math.max(0, reversalDip - dt * 11.5);
  const stateHeadshake = /shake|head|wash|thrash|turn|kick|wag/.test(behaviour);
  const stateSprint = behaviour === 'run' || behaviour === 'steady_drive' || /sprint|dash|surge|charge|burst|drive/.test(behaviour);
  const stateHold = effSpeed < 0.055 && cont.cut < 0.01 && absPanRate < 0.12 && Math.abs(accLine) < 0.8;
  const shakeRate = smooth01((absPanRate - 0.55) / 1.45) * smooth01((Math.abs(accLine) - 0.9) / 5.0);
  const shakeTarget = Math.max(
    stateHeadshake ? 0.56 + shakeRate * 0.44 : 0,
    headshakePulse * 0.92,
    reversed ? 0.82 : 0,
    shakeRate * 0.72
  );
  headshakeBurst = headshakeBurst + (shakeTarget - headshakeBurst) * Math.min(1, dt * (shakeTarget > headshakeBurst ? 13 : 4.6));
  panRatePrev = dPanDt;

  const speedGate = smooth01((effSpeed - 0.045) / 0.22);
  const lateralGate = smooth01((absPanRate - 0.16) / 1.10);
  const accelGate = smooth01((Math.abs(accLine) - 1.5) / 5.2);
  const runGate = stateSprint ? smooth01((effSpeed - 0.48) / 1.35) : 0;
  const cutTravel = Math.max(lateralGate, runGate, accelGate * 0.28, headshakeBurst * 0.30, smooth01((effSpeed - 0.28) / 1.2) * 0.65);
  const effectiveCutSpeed = effSpeed * clamp(speedGate * (0.52 + cutTravel * 0.64), 0, 1.18);
  const deadCut = effectiveCutSpeed < 0.045 || stateHold;

  // Subtle acoustic Doppler micro-shift as the slicing entry sweeps across stereo field or surges
  const dopplerK = clamp(1 + Math.abs(dPanDt) * 0.018 - dPanDt * panSmooth * 0.028 + clamp(accLine / 14, -0.03, 0.045), 0.93, 1.09);

  const wantCut = !deadCut && (cont.cut > 0.008 || effSpeed > 0.045 || line.sliceFloor > 0.02);
  if (wantCut || (nodes.cut && !nodes.cut.idle)) {
    const cut = ensure('cut', buildCutNode);
    cut.idle = !wantCut;

    const tensK = clamp(effTension, 0, 1);
    let matKey = LINEKIND[rig.line] ? rig.line : 'braid';
    if (matKey === 'mono' && diamMm >= 0.22 && tensK > 0.42) matKey = 'fluoro';
    const LK = LINEKIND[matKey];

    const s = clamp((effectiveCutSpeed - 0.045) / 3.8, 0, 1);
    const slowWhisper = smooth01((effectiveCutSpeed - 0.045) / 0.205);
    const diamFactor = clamp(0.26 / Math.max(0.10, diamMm), 0.76, 1.24);
    const drive = clamp(Math.pow(s, 0.85) * 0.78 + tensK * 0.22, 0, 1);
    const accelLift = accLine > 0 ? clamp(accLine * 58, 0, 240) : clamp(accLine * 26, -180, 0);
    const headshakeLift = headshakeBurst * (180 + headshakePulse * 140);
    const rawCutHz = effectiveCutSpeed < 0.25
      ? 380 + slowWhisper * 240
      : meniscusPitchHz(effectiveCutSpeed);
    const cutMainHz = clamp(rawCutHz + accelLift + headshakeLift, 380, 5800);
    const cutUpperHz = clamp(cutMainHz * (effectiveCutSpeed < 0.65 ? 1.32 : effectiveCutSpeed < 1.8 ? 1.56 : 1.30) + 160, 680, 6100);
    const pulseDuck = 1 - reversalDip * 0.42;
    const pulseAccent = 1 + headshakePulse * 0.34;
    const slicePresence = deadCut ? 0 : clamp(pulseDuck * pulseAccent * (stateSprint ? 1.10 : 0.86), 0.18, 1.48);

    // Wake foundation whispers warmly at 195-310 Hz on slow drift and opens to 1150 Hz on fast cuts
    const fWhoosh = clamp((195 + cutMainHz * 0.13 + (LK.fMax - LK.fMin) * drive * 0.18) * (0.90 + 0.10 * diamFactor) * dopplerK, 195, 1180);
    const qWhoosh = clamp(LK.qMin + (LK.qMax - LK.qMin) * (0.45 * s + 0.55 * tensK), 0.65, 1.25);
    safeTarget(cut.whooshBP.frequency, fWhoosh, now, 0.055, 280);
    safeTarget(cut.whooshBP.Q, qWhoosh, now, 0.055, 0.82);

    for (const k of Object.keys(cut.beds)) {
      safeTarget(cut.beds[k].g.gain, k === matKey ? 1 : 0, now, k === matKey ? 0.08 : 0.20);
    }

    const whooshLevel = deadCut ? 0 : (0.08 * slowWhisper + 0.92 * Math.pow(s, 0.92)) * (0.45 + 0.55 * tensK) * (0.85 + 0.25 * slicePresence);
    safeTarget(cut.whooshG.gain, LK.whoosh * whooshLevel, now, deadCut ? 0.02 : 0.05);
    safeTarget(cut.bodyLP.frequency, clamp(220 + cutMainHz * 0.11, 240, 920), now, 0.06, 380);
    safeTarget(cut.bodyG.gain, deadCut ? 0 : LK.body * Math.pow(s, 0.98) * (0.82 + 0.18 * tensK), now, deadCut ? 0.02 : 0.05);

    // Dual-formant meniscus pitch: soft low-cutoff whisper at slow speed, bright rip on high-tension surges
    const qFormant = clamp(1.55 + tensK * 1.35 + s * 0.85 + headshakeBurst * 0.45, 1.5, 4.2);
    safeTarget(cut.sliceF1.frequency, cutMainHz * (0.92 + 0.08 * diamFactor) * dopplerK, now, 0.042, 760);
    safeTarget(cut.sliceF2.frequency, cutUpperHz * (0.94 + 0.06 * diamFactor) * dopplerK, now, 0.042, 1380);
    safeTarget(cut.sliceF1.Q, qFormant, now, 0.06, 2.4);
    safeTarget(cut.sliceF2.Q, qFormant * 0.88, now, 0.06, 2.1);
    const lpCeil = effectiveCutSpeed < 0.25
      ? 1250 + slowWhisper * 650
      : Math.max(LK.silkLP * (0.62 + 0.38 * s), cutUpperHz + 580) + tensK * 360;
    safeTarget(cut.silkLP.frequency, clamp(lpCeil, 1250, 6200), now, 0.06, 4200);

    const silkGate = deadCut ? 0 : Math.pow(clamp((effectiveCutSpeed - 0.18) / 2.65, 0, 1), 1.05) * (0.20 + 0.80 * tensK) * slicePresence;
    safeTarget(cut.silkG.gain, (LK.silk * 1.68 + 0.052 * tensK) * silkGate, now, deadCut ? 0.02 : 0.045);

    // Micro-bubble zipper pulses harder during fast cuts & lateral reversals, silent at slow drift
    const zipFreq = clamp((580 + Math.min(1320, cutMainHz * 0.28) + headshakeBurst * 180) * dopplerK, 580, 1920);
    const zipGate = deadCut ? 0 : Math.pow(clamp((effectiveCutSpeed - 0.22) / 2.35, 0, 1), 1.08) * (0.28 + 0.72 * tensK) * (0.88 + headshakeBurst * 0.40) * pulseDuck;
    safeTarget(cut.zipBP.frequency, zipFreq, now, 0.05, 980);
    safeTarget(cut.zipSrc.playbackRate, clamp((0.80 + s * 0.65 + headshakeBurst * 0.10) * dopplerK, 0.74, 1.85), now, 0.05, 1);
    safeTarget(cut.zipG.gain, 0.102 * zipGate, now, deadCut ? 0.02 : 0.045);

    if (cut.pan.pan) safeTarget(cut.pan.pan, panSmooth, now, 0.055);
    const open = !deadCut && (effectiveCutSpeed > 0.045 || cont.cut > 0.01 || line.sliceFloor > 0.02);
    const cutGain = open
      ? clamp(0.28 * slowWhisper + s * 1.24 + headshakeBurst * 0.22 + (stateSprint ? 0.14 : 0), 0.06, 1.82)
      : 0;
    safeTarget(cut.outG.gain, cutGain, now, open ? (headshakeBurst > 0.16 ? 0.03 : 0.05) : 0.02);
    sliceMix = open ? clamp(silkGate * 0.86 + whooshLevel * 0.58 + headshakeBurst * 0.22, 0, 1) : sliceMix * Math.max(0, 1 - dt * 6.5);

    // Rod-sweep / lift acceleration rip.
    cutT = Math.max(0, cutT - dt);
    if (!deadCut && cutT <= 0 && (accLine > 5.3 || (absPanRate > 1.5 && accLine > 3.2)) && effectiveCutSpeed > 0.42) {
      cutT = 0.58;
      const k = clamp(Math.max((accLine - 5.3) / 8.8, (absPanRate - 1.5) / 2.2), 0.18, 1);
      const src = noiseSrc();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.65;
      bp.frequency.setValueAtTime(Math.max(1650, cutMainHz * 0.82), now);
      bp.frequency.exponentialRampToValueAtTime(finClamp(2900 + k * 2550, 2400, 5600, 3900), now + 0.046);
      bp.frequency.exponentialRampToValueAtTime(1750, now + 0.22);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5800;
      const g = ctx.createGain();
      env(g, now, 0.012, 0.042 + k * 0.070, 0.18 + k * 0.08);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      src.connect(bp); bp.connect(lp); lp.connect(g);
      if (p) { p.pan.value = finClamp(panSmooth, -1, 1, 0); g.connect(p); p.connect(fightBus); }
      else g.connect(fightBus);
      src.start(now); src.stop(now + 0.34 + k * 0.08);
    }
  } else {
    sliceMix = sliceMix * Math.max(0, 1 - dt * 6.5);
  }
  vPrev = vSmooth;

  /* ---- Layer 2: Tianyuan Deng Gang Signature Aeolian Wind-Line Singing & Kármán Vortex Whistle ----
     ("呜——嗡——咻——！！" coupled Strouhal f_s ≈ 0.195 * v / d + taut string resonance, 260 ~ 1320 Hz) */
  const aeolianSpeed = !deadCut && motionSpeed > 0.14
    ? Math.max(effectiveCutSpeed, line.aeolianFloor > 0.04 ? 0.38 + line.aeolianFloor * 2.2 : 0)
    : 0;
  const tautEnough = (effTension > 0.42 || effLoadKg > 1.2 || (line.aeolianFloor > 0.04 && !deadCut)) && !stateHold;
  const baseAeolianPitch = aeolianPitchHz(aeolianSpeed);
  const fastEnough = baseAeolianPitch > 0;
  const wantAeolian = tautEnough && fastEnough && !deadCut;
  if (wantAeolian || (nodes.aeolian && !nodes.aeolian.idle)) {
    const ae = ensure('aeolian', buildAeolianNode);
    ae.idle = !wantAeolian;

    // Strouhal relation f_s ≈ 0.195 * v_air / d coupled with taut string tension sqrt(T):
    // In big-game tug-of-war, the upper air-span whips at ~2.8-5.4x the water-entry speed.
    const tensOver = clamp((Math.max(effTension, effLoadKg > 1.2 ? 0.44 + clamp((effLoadKg - 1.2) / 14, 0, 0.54) : 0) - 0.36) / 0.64, 0, 1);
    const tensSing = singingLoadSqrt(effTension);
    const speedOver = clamp((Math.max(aeolianSpeed, line.aeolianFloor * 1.7) - 0.65) / 4.85, 0, 1);
    const vAirEff = (0.36 + aeolianSpeed * (1.10 + 1.02 * tensOver + 0.42 * tensSing)); // effective cross-flow velocity (m/s)
    const dEffMm = clamp(diamMm * 0.72 + 0.11, 0.17, 0.58);       // boundary-layer effective cylinder diameter
    const fStrouhal = 0.195 * (vAirEff * 1000) / dEffMm;          // Hz (0.195 * v / d)
    const fString = (225 + 275 * tensSing + 355 * Math.sqrt(clamp(effTension, 0.1, 1.15)) + 320 * speedOver) * clamp(0.28 / dEffMm, 0.78, 1.22);
    const physicalPitch = clamp((fStrouhal * 0.34 + fString * 0.66) * dopplerK, 260, 1320);
    const fTarget = clamp(
      baseAeolianPitch * (0.76 - tensSing * 0.10) + physicalPitch * (0.24 + tensSing * 0.10) + headshakePulse * 110 + (accLine > 0 ? Math.min(95, accLine * 30) : Math.max(-85, accLine * 18)),
      260, 1320
    );

    const tcPitch = fTarget > ae.fCur ? 0.068 : 0.125;
    ae.fCur = fTarget;

    safeTarget(ae.vor1.frequency, fTarget, now, tcPitch, 440);
    safeTarget(ae.vor2.frequency, Math.min(2360, fTarget * 2.0), now, tcPitch, 880);
    safeTarget(ae.oscSub.frequency, fTarget * 0.5, now, tcPitch, 220);
    safeTarget(ae.osc1.frequency, fTarget, now, tcPitch, 440);
    safeTarget(ae.osc2.frequency, fTarget * 2.0, now, tcPitch, 880);
    safeTarget(ae.osc3.frequency, Math.min(3400, fTarget * 3.01), now, tcPitch, 1320);

    // Vibrato depth scales organically with pitch (~0.75% natural stall-flutter)
    safeTarget(ae.vibDepth1.gain, fTarget * (0.0058 + 0.0038 * tensOver + headshakeBurst * 0.0014), now, 0.1, 3.5);
    safeTarget(ae.vibDepth2.gain, fTarget * (0.0030 + headshakeBurst * 0.0008), now, 0.1, 2.0);
    safeTarget(ae.vibDepth2x.gain, fTarget * (0.0105 + headshakeBurst * 0.0028), now, 0.1, 6.5);
    safeTarget(ae.toneLP.frequency, clamp(1650 + fTarget * 1.55 + headshakeBurst * 180, 1750, 3600), now, 0.09, 2400);

    const isTaiPole = effMode === 'tai' || rig.reel === 'none';
    safeTarget(ae.gSub.gain, isTaiPole ? 0.32 : 0.20, now, 0.12, 0.25);

    const rawLevel = wantAeolian
      ? clamp(Math.pow(speedOver, 0.88) * (0.22 + 0.58 * tensOver + 0.20 * tensSing) * (0.92 + headshakeBurst * 0.18) + line.aeolianFloor * 0.28, 0, 1.15)
      : 0;
    const modeBoost = isTaiPole ? 1.28 : 1.04;
    const targetGain = wantAeolian ? clamp(0.116 * rawLevel * modeBoost * (1 - reversalDip * 0.18), 0, 0.19) : 0;

    if (ae.pan.pan) safeTarget(ae.pan.pan, clamp(panSmooth * 0.85, -0.88, 0.88), now, 0.075);
    safeTarget(ae.outG.gain, targetGain, now, wantAeolian ? 0.055 : 0.016);
    aeolianMix = wantAeolian ? clamp(rawLevel, 0, 1) : aeolianMix * Math.max(0, 1 - dt * 6.5);
  } else {
    aeolianMix = aeolianMix * Math.max(0, 1 - dt * 6.5);
  }

  /* Sub-surface heavy fish turn boil */
  if (fight.on) {
    const b = fight.behaviour;
    if (b !== behPrev) {
      const turn = ((behPrev === 'run' || behPrev === 'steady_drive') && b !== 'jump') || b === 'dig' || b === 'deep_sink';
      if (turn && fight.near < 0.85 && boilT <= 0) {
        boilT = 1.2;
        const big = clamp((fight.kg || 1) / 6, 0, 1);
        play(T(big > 0.45 ? 'boilB' : 'boilS'), { gain: 0.12 + big * 0.26, bus: fightBus, rate: 1.12 - big * 0.26, pan: panSmooth * 0.7 });
      }
      behPrev = b;
    }
    boilT = Math.max(0, boilT - dt);
  } else {
    behPrev = null;
  }

  /* Taut line & loaded carbon blank structural tension hum near breaking strain:
     Low-Q (0.85-1.15) hollow carbon mandrel resonance + wind-shear hum with ZERO pitch warble. */
  if (cont.sing > 0.52 || nodes.sing) {
    const sing = ensure('sing', buildSingNode);
    const singRise = singingLoadSqrt(cont.sing);
    const humBed = smooth01((cont.sing - 0.38) / 0.18);
    const sf = clamp(205 + humBed * 38 + singRise * 335, 200, 620);
    safeTarget(sing.fMandrel.frequency, clamp(158 + humBed * 34 + singRise * 118, 155, 320), now, 0.14, 195);
    safeTarget(sing.f.frequency, sf, now, 0.14, 320);
    safeTarget(sing.f2.frequency, sf * (2.18 + singRise * 0.62), now, 0.14, 820);
    fadeNode('sing', sing.g, cont.sing > 0.42 ? (0.032 + singRise * 0.108) * Math.min(1, humBed * 0.68 + singRise * 0.88 + 0.16) : 0, 0.16);
  }

  /* Carbon-fiber blank deep-arc micro-stick-slip creak & guide-wrap thread tension ticks */
  {
    const load = fight.on ? fight.tension / Math.max(0.1, fight.lineKg) : cont.creak;
    const dLoad = (load - loadPrev) / Math.max(dt, 1e-3);
    loadPrev = load;
    const over = clamp((load - 0.46) / 0.52, 0, 1);
    const pumpSurge = load > 0.38 && dLoad > 0.85 ? clamp((dLoad - 0.85) / 2.2, 0, 0.75) : 0;
    creakT -= dt * (1 + pumpSurge * 2.6);
    if ((over > 0.02 || pumpSurge > 0.18) && creakT <= 0) {
      const intensity = clamp(Math.max(over, pumpSurge * 0.85), 0.05, 1);
      creakT = rand(0.46, 1.28) / (0.38 + intensity * 2.35);
      const cPan = finClamp(panSmooth * 0.3 + rand(-0.18, 0.18), -0.8, 0.8, 0);
      play(T('creak' + ((Math.random() * 3) | 0)), {
        gain: 0.032 + intensity * 0.115,
        bus: fightBus,
        rate: rand(0.92, 1.08),
        pan: cPan,
        send: 0.07
      });
      // Synthesize subtle hollow graphite fiber & epoxy guide-foot stick-slip micro-grains (< 2.7 kHz)
      const grains = 2 + ((intensity * 3.5 + Math.random()) | 0);
      let gt = now + 0.004;
      for (let gi = 0; gi < grains; gi++) {
        gt += rand(0.007, 0.022);
        const sCr = noiseSrc();
        const fTube = ctx.createBiquadFilter(); fTube.type = 'bandpass';
        fTube.frequency.value = rand(360, 640) * (0.95 + intensity * 0.16);
        fTube.Q.value = 2.4;
        const fWrap = ctx.createBiquadFilter(); fWrap.type = 'peaking';
        fWrap.frequency.value = rand(1180, 1780);
        fWrap.Q.value = 1.9;
        fWrap.gain.value = 3.5;
        const lpCr = ctx.createBiquadFilter(); lpCr.type = 'lowpass'; lpCr.frequency.value = 2650;
        const gCr = ctx.createGain();
        const gp = (0.014 + intensity * 0.032) * rand(0.65, 1.1) * Math.pow(0.86, gi);
        env(gCr, gt, 0.0012, gp, rand(0.012, 0.026));
        const pCr = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        sCr.connect(fTube); fTube.connect(fWrap); fWrap.connect(lpCr); lpCr.connect(gCr);
        if (pCr) { pCr.pan.value = cPan; gCr.connect(pCr); pCr.connect(fightBus); }
        else gCr.connect(fightBus);
        sCr.start(gt); sCr.stop(gt + 0.045);
      }
    }
  }

  /* Low harmonic tension bed under an active fight */
  endHold = Math.max(0, endHold - dt);
  if (fight.on && endHold <= 0) {
    const bed = ensure('bed', buildBedNode);
    const b = fight.behaviour;
    const target = clamp(0.2 + Math.min(0.12, (fight.t || 0) / 45 * 0.12) + fight.near * 0.45 + (b === 'run' ? 0.22 : b === 'jump' || b === 'rise' ? 0.28 : 0) + Math.min(0.2, payRate * 0.08), 0, 1);
    excite = excite + (target - excite) * Math.min(1, dt * 0.8);
    const breath = 0.75 + 0.25 * Math.sin(now * 0.9);
    safeTarget(tensionBus.gain, 0.018 * excite * breath, now, 0.5);
    safeTarget(bed.voices[3].o.frequency, bed.voices[3].base * (1 + excite * 0.05), now, 0.8, bed.voices[3].base);
  } else if (endHold <= 0) {
    excite = excite * Math.max(0, 1 - dt * 0.3);
    if (nodes.bed) safeTarget(tensionBus.gain, 0.0012 * excite, now, 1.4);
  }

  /* Duck background ambience while a fish is running hard or line is whistling */
  {
    const activity = fight.on
      ? clamp(payRate / 4.8 + (cont.reel > 0.2 ? 0.22 : 0) + sliceMix * 0.35 + aeolianMix * 0.45, 0, 1)
      : 0;
    const target = 1 - 0.42 * activity;
    safeTarget(duck.gain, target, now, target < duckCur ? 0.14 : 0.7, 1);
    duckCur = target;
  }

  /* Smooth rain-on-water droplet patter modulation (strictly 0 CPU & 0 active nodes when rain === 0) */
  {
    if (typeof window !== 'undefined'
      && window.__fida
      && window.__fida.game
      && window.__fida.game.sky
      && window.__fida.game.sky.weather) {
      const liveRain = finClamp(window.__fida.game.sky.weather.rain || 0, 0, 1.6, 0);
      if (liveRain !== lastSkyWeatherRain) {
        lastSkyWeatherRain = liveRain;
        ambRainTarget = liveRain;
      }
    }

    if (ambRainTarget > 0.001 || ambRainSmooth > 0.0005) {
      const rate = ambRainTarget > ambRainSmooth ? 2.6 : 1.8;
      ambRainSmooth += (ambRainTarget - ambRainSmooth) * Math.min(1, dt * rate);
      if (ambRainTarget <= 0.001 && ambRainSmooth < 0.0008) {
        ambRainSmooth = 0;
        rainDropAcc = 0;
        stopRainPatterNode();
      } else {
        const pn = ensureRainPatterNode();
        if (pn) {
          const rk = clamp(ambRainSmooth, 0, 1.35);
          safeTarget(pn.g.gain, 0.058 * Math.min(1.25, rk), now, 0.18, 0);
          safeTarget(pn.hp.frequency, 920 - 150 * Math.min(1, rk), now, 0.22, 820);
          safeTarget(pn.lp.frequency, 3750 + 850 * Math.min(1, rk), now, 0.22, 4400);
        }
        if (loops.rain && loops.rain.g) {
          const stormK = clamp((ambRainSmooth - 0.95) / 0.45, 0, 1);
          const softR = clamp(ambRainSmooth * (1 - stormK * 0.28), 0, 1.2);
          safeTarget(loops.rain.g.gain, 0.034 * softR * 0.72, now, 0.25, 0);
        }
        if (loops.rainWater && loops.rainWater.g) {
          safeTarget(loops.rainWater.g.gain, 0.025 * ambRainSmooth * 0.72, now, 0.25, 0);
        }
        if (!fight.on && ambRainSmooth > 0.03) {
          const dropsPerSec = 3.2 + 5.8 * Math.min(1.2, ambRainSmooth);
          rainDropAcc += dt * dropsPerSec * rand(0.7, 1.3);
          if (rainDropAcc >= 1) {
            rainDropAcc = Math.min(0.35, rainDropAcc - 1);
            playRainWaterDroplet(ambRainSmooth);
          }
        }
      }
    }
  }

  /* cont.heart intentionally silent: fights rely on physical drag ratchets, rod creaks, and line shear */
}

let dragAcc = 0, runT = 0, vPrev = 0, cutT = 0, boilT = 0, behPrev = null, loadPrev = 0;

/* Physical acoustic parameters per line material:
   - braid (PE 八编): full 250-980 Hz whoosh + silky, fine 8-strand high-frequency sheen ("咻——")
   - fluoro (碳线): dense, crisp 250-920 Hz cut + tight, focused mid-high taut shear
   - mono (尼龙单丝): warm, steady, damped 240-840 Hz cleavage + gentle soft airflow
   - fly (飞蝇涂塑线): deep, heavy, rounded 240-740 Hz water-film sweep */
const LINEKIND = {
  braid:  { tex: 'rip',       fMin: 250, fMax: 980, qMin: 0.72, qMax: 1.15, whoosh: 0.24, body: 0.11, silk: 0.072, silkF: [1680, 3350], silkQ: 0.96, silkLP: 4900, silkV: 0.95 },
  fluoro: { tex: 'ripFluoro', fMin: 250, fMax: 920, qMin: 0.76, qMax: 1.12, whoosh: 0.23, body: 0.12, silk: 0.050, silkF: [1350, 2600], silkQ: 0.90, silkLP: 4100, silkV: 1.10 },
  mono:   { tex: 'ripMono',   fMin: 240, fMax: 840, qMin: 0.68, qMax: 0.98, whoosh: 0.22, body: 0.13, silk: 0.032, silkF: [1050, 1980], silkQ: 0.78, silkLP: 3300, silkV: 1.25 },
  fly:    { tex: 'ripFly',    fMin: 240, fMax: 740, qMin: 0.65, qMax: 0.88, whoosh: 0.23, body: 0.16, silk: 0.020, silkF: [820,  1520], silkQ: 0.70, silkLP: 2600, silkV: 1.45 }
};

const RIGS = {
  spin: { perM: 81, teeth: 1, heavy: 0, gain: 0.046, groan: 0.0024 },
  bait: { perM: 76, teeth: 1, heavy: 1, gain: 0.038, groan: 0.0018 },
  conv: { perM: 62, teeth: 1, heavy: 1, gain: 0.058, groan: 0.0028 },
  fly:  { perM: 54, teeth: 1, heavy: 1, gain: 0.042, groan: 0.0014 },
  none: { perM: 0,  teeth: 0, heavy: 0, gain: 0,     groan: 0 }
};

function fightEnd(lost) {
  killFightLoadSlimshi(80);
  if (!ctx || !nodes.bed) return;
  const now = ctx.currentTime;
  for (const v of nodes.bed.voices) {
    const f = finClamp(v.o.frequency.value, 20, 2000, v.base);
    v.o.frequency.cancelScheduledValues(now);
    v.o.frequency.setValueAtTime(f, now);
    v.o.frequency.exponentialRampToValueAtTime(Math.max(20, f * (lost ? 0.89 : 1.5)), now + (lost ? 0.9 : 1.6));
    safeTarget(v.o.frequency, v.base, now + 3.5, 0.1, v.base);
  }
  const curG = finClamp(tensionBus.gain.value, 0, 1, 0);
  tensionBus.gain.cancelScheduledValues(now);
  tensionBus.gain.setValueAtTime(curG, now);
  if (lost) {
    safeTarget(tensionBus.gain, 0, now + 0.15, 0.3);
  } else {
    tensionBus.gain.linearRampToValueAtTime(curG * 1.3 + 0.004, now + 0.4);
    safeTarget(tensionBus.gain, 0, now + 0.5, 0.7);
  }
  excite = 0; endHold = 3;
}
let endHold = 0;
const LOST = new Set(['snap', 'unhook', 'spooled', 'straighten', 'lurker']);
bus.on('spot-loaded', (ev) => {
  if (bucketL) { bucketL.stop(); bucketL = null; }
  if (ev && typeof ev.mode === 'string' && ev.mode) liveModeId = ev.mode;
});
bus.on('strike', () => {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - lastWhipAt < 0.08) return;
  lastStrikeBusAt = now;
  // Modes already call sfx.whoosh(0.45) on strike; add the crisp upper rod-tip snap + water-skin mainline rip ("呲啪！")
  sfx.hooksetWhip(0.72, false, { skipBlank: true, skipRip: false });
});
bus.on('hooked', (ev) => {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - lastWhipAt < 0.04 && lastStrikeBusAt < now - 0.08) return;
  const kg = fin(ev && ev.c && ev.c.weightKg, 0.5);
  const qual = finClamp(ev && ev.quality, 0.45, 1.1, 0.85);
  const alreadyRipped = (now - lastStrikeBusAt) < 0.09;
  const heavy = kg >= 0.85 ? clamp(0.32 + Math.sqrt(Math.max(0, kg - 0.6)) * 0.34, 0.32, 1.32) * (0.78 + 0.22 * qual) : 0;
  if (!alreadyRipped || heavy > 0) {
    sfx.hooksetWhip(clamp(0.58 + Math.min(0.65, kg * 0.08), 0.55, 1.25), heavy, {
      skipBlank: true,
      skipRip: alreadyRipped
    });
  }
});
bus.on('result', (why) => { if (LOST.has(why)) fightEnd(true); });
bus.on('landed', () => fightEnd(false));
bus.on('landing', (ev) => {
  if (!ctx || !ev || ev.noNet) return;
  const kg = finClamp(ev.c && ev.c.weightKg ? ev.c.weightKg : 1.2, 0.2, 30, 1.2);
  const sz = clamp(0.42 + Math.sqrt(kg) * 0.18, 0.42, 1.35);
  setTimeout(() => sfx.splash(sz, rand(-0.12, 0.12)), 140);
});

/* One-shots belonging to the active fight */
export const fightSfx = {
  run(power = 1) {
    if (!ctx) return;
    const p = finClamp(power, 0.1, 1.6, 1);
    const t = ctx.currentTime;
    const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.75;
    f.frequency.setValueAtTime(210, t);
    f.frequency.exponentialRampToValueAtTime(780, t + 0.22);
    f.frequency.exponentialRampToValueAtTime(175, t + 0.78);
    const g = ctx.createGain(); env(g, t, 0.05, 0.2 * Math.min(1.3, p), 0.78);
    s.connect(f); f.connect(g); g.connect(fightBus); s.start(t); s.stop(t + 0.95);
  },
  gulp() {
    play(T('wallow'), { gain: 0.18, bus: fightBus, rate: rand(0.92, 1.08) });
  },
  /* Line peeling smoothly off the spool lip & through guides on the cast */
  zip(len = 0.6) {
    if (!ctx) return;
    const dur = finClamp(len, 0.08, 2.5, 0.6);
    const t = ctx.currentTime;
    const s = noiseSrc();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.25;
    f.frequency.setValueAtTime(3100, t);
    f.frequency.exponentialRampToValueAtTime(1350, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800;
    const g = ctx.createGain();
    env(g, t, Math.min(0.045, dur * 0.25), 0.075, Math.max(0.04, dur - 0.03));
    s.connect(f); f.connect(lp); lp.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + dur + 0.06);
  },
  thrash(size = 0.5) {
    const k = finClamp(size, 0.1, 1.5, 0.5);
    play(splashBuf(0.9), { gain: 0.12 + k * 0.28, bus: fightBus, rate: 1.1 - k * 0.2, pan: rand(-0.4, 0.4) });
    setTimeout(() => sfx.splash(0.2 + k * 0.3), 120 + Math.random() * 120);
  }
};
