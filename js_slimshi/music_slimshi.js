/* 3A Dynamic Acoustic Instrumental Score for Fida:
   - Physical Plucked String Synthesis: Karplus-Strong with Pluck-Position Comb Filtering,
     Flesh Fingerpad Softness Lowpass, 4-Stage Cedar/Paulownia Wood Body Formant Resonators
     (108 Hz, 228 Hz, 475 Hz, 960 Hz), and delicate Guzheng Pitch Vibrato & Grace Bends (吟揉微滑音);
   - Breathy Bamboo Xiao / Dizi with onset embouchure chiff & delayed abdominal vibrato,
     floating over a warm bowed Cello & Natural Harmonics ensemble pad;
   - Authored Multi-Bar Themes + 6-12s RDR2/BotW Outdoor Nature Breathing Silence in `calm`,
     switching organically between Jiangnan Guzheng/Xiao, Lakeside Cedar Fingerstyle Guitar,
     and Frozen-Lake Crystalline Harmonics by spot, mode, and day/night;
   - `bite`: Tianyuan Deng Gang "black-float breath-hold" (-9 dB instant hush + faint heartbeat harmonic);
   - `fight`: Restrained fingerpicked Guitar/Pipa syncopation over a warm Cello bed + -5 dB dynamic
     mid-high sidechain ducking whenever reel drag screams or taut line slices/whistles;
   - `win`: Warm radiant acoustic harmonic arpeggio & wide cello chord bloom (zero harsh gong). */

import { audioCtx, setFightState, setRig, fightMix } from './audio_slimshi.js';
import { clamp, rand, pick, bus as events } from './core_slimshi.js';

const LOST = new Set(['snap', 'unhook', 'spooled', 'straighten', 'lurker']);

const MAJ = [0, 2, 4, 7, 9];          // D Gong pentatonic: D E F# A B
const MIN = [0, 3, 5, 7, 10];         // D Minor pentatonic: D F G A C
const ROOT = 50;                      // D3 (146.83 Hz)

const fin = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const finClamp = (v, lo, hi, fb = lo) => clamp(Number.isFinite(v) ? v : fb, lo, hi);
const hz = (m) => 440 * Math.pow(2, (finClamp(m, 24, 102, 50) - 69) / 12);

/* Hand-authored 3-5 bar outdoor acoustic themes in D (8 eighth-note steps per 4/4 bar).
   Note tuple: [stepOffset, midiNote, velocity(0..1), brightness(0..1), ornament(null|'slide'|'vib'|'harm')] */
const THEMES = [
  // 0: Lakeside Morning Cedar Fingerstyle Guitar (NDYakAngler / RDR2 Drop-D Travis-picked warmth, 4 bars)
  {
    id: 'lakeside_guitar', style: 'guitar', bars: 4,
    chords: [
      [0,  [38, 45, 54, 57]], // D (D2 A2 F#3 A3)
      [8,  [43, 47, 50, 57]], // G6/B
      [16, [45, 52, 55, 57]], // A7sus4
      [24, [38, 45, 50, 54]]  // Dadd9
    ],
    notes: [
      // Bar 1: Dadd9 warm thumb-and-finger motif
      [0, 38, 0.56, 0.42, null], [1, 57, 0.34, 0.48, null], [2, 66, 0.52, 0.62, 'slide'], [3, 50, 0.30, 0.40, null],
      [4, 45, 0.44, 0.40, null], [5, 64, 0.42, 0.56, null], [6, 62, 0.48, 0.58, null],    [7, 57, 0.28, 0.44, null],
      // Bar 2: Gmaj6 gentle lift
      [8, 43, 0.54, 0.40, null], [9, 55, 0.32, 0.45, null], [10, 62, 0.50, 0.60, null],   [11, 66, 0.44, 0.64, null],
      [12, 50, 0.40, 0.42, null],[14, 69, 0.52, 0.66, 'vib'], [15, 66, 0.34, 0.52, null],
      // Bar 3: Asus4 -> Aadd9 answer
      [16, 45, 0.54, 0.42, null],[17, 57, 0.32, 0.46, null], [18, 64, 0.50, 0.58, null],  [19, 62, 0.42, 0.54, null],
      [20, 52, 0.38, 0.42, null],[22, 59, 0.46, 0.56, 'slide'],[23, 57, 0.32, 0.45, null],
      // Bar 4: Dadd9 open resolution + natural harmonic bell
      [24, 38, 0.58, 0.42, null],[25, 50, 0.34, 0.45, null], [26, 54, 0.46, 0.54, null],  [28, 62, 0.44, 0.58, 'vib'],
      [30, 74, 0.32, 0.78, 'harm']
    ],
    flute: null
  },

  // 1: Misty Jiangnan Guzheng & Dongxiao Dialogue (烟波渔唱 · 古筝洞箫应答, 4 bars)
  {
    id: 'jiangnan_guzheng', style: 'guzheng', bars: 4,
    chords: [
      [0,  [38, 45, 50, 54]], // D Gong
      [8,  [47, 54, 57, 62]], // B Yu
      [16, [43, 50, 55, 59]], // G
      [24, [38, 45, 50, 57]]  // D
    ],
    notes: [
      // Bar 1: Cascading paulownia guzheng arpeggio with 吟揉 vibrato
      [0, 50, 0.52, 0.62, null], [1, 57, 0.38, 0.64, null], [2, 62, 0.46, 0.68, null], [3, 66, 0.56, 0.74, 'vib'],
      [5, 69, 0.44, 0.72, 'slide'], [6, 66, 0.40, 0.66, null],
      // Bar 2: Tender descent into B Yu
      [8, 47, 0.48, 0.56, null], [9, 54, 0.36, 0.60, null], [10, 62, 0.50, 0.70, 'vib'], [12, 59, 0.46, 0.66, null],
      [14, 57, 0.42, 0.62, null],
      // Bar 3: Sparse accompaniment making space for Dongxiao answer
      [16, 43, 0.48, 0.54, null],[18, 50, 0.34, 0.56, null], [20, 59, 0.40, 0.64, 'slide'],
      // Bar 4: Warm octave cadence ("珠落玉盘")
      [24, 38, 0.54, 0.54, null],[25, 50, 0.38, 0.58, null], [26, 57, 0.42, 0.62, null], [27, 62, 0.48, 0.68, 'vib'],
      [29, 74, 0.34, 0.80, 'harm']
    ],
    flute: [
      [16.5, 69, 2.4, 0.85], // A4 gentle breath entry
      [20.5, 71, 1.3, 0.78], // B4 grace lift
      [22.5, 66, 3.2, 0.90]  // F#4 warm lingering sigh
    ]
  },

  // 2: Mountain Stream Open-Tuning Guitar (山溪清流指弹, 4 bars)
  {
    id: 'stream_fingerstyle', style: 'guitar', bars: 4,
    chords: [
      [0,  [38, 45, 52, 57]], // Dsus2
      [8,  [43, 50, 54, 59]], // Gmaj7
      [16, [40, 47, 52, 55]], // Em7
      [24, [38, 45, 50, 54]]  // D
    ],
    notes: [
      [0, 38, 0.54, 0.44, null], [1, 57, 0.34, 0.50, null], [2, 64, 0.50, 0.62, null], [3, 66, 0.52, 0.66, 'slide'],
      [4, 50, 0.36, 0.44, null], [6, 69, 0.48, 0.65, 'vib'],[7, 64, 0.34, 0.52, null],
      [8, 43, 0.52, 0.42, null], [9, 55, 0.34, 0.48, null], [10, 59, 0.46, 0.58, null],[11, 62, 0.50, 0.62, null],
      [13, 66, 0.44, 0.64, null],[15, 62, 0.32, 0.52, null],
      [16, 40, 0.50, 0.40, null],[17, 52, 0.34, 0.46, null],[18, 59, 0.48, 0.58, 'slide'],[20, 45, 0.48, 0.42, null],
      [21, 57, 0.34, 0.48, null],[22, 64, 0.46, 0.60, null],
      [24, 38, 0.56, 0.44, null],[25, 50, 0.36, 0.46, null],[26, 57, 0.42, 0.52, null],[27, 66, 0.50, 0.64, 'vib'],
      [30, 69, 0.30, 0.76, 'harm']
    ],
    flute: null
  },

  // 3: Sunset Reservoir Pastoral (落日归舟 · 五小节抒情慢板, 5 bars)
  {
    id: 'sunset_reservoir', style: 'guzheng', bars: 5,
    chords: [
      [0,  [38, 45, 50, 54]], // D
      [8,  [42, 49, 54, 57]], // F#m7
      [16, [43, 50, 55, 59]], // G
      [24, [45, 52, 57, 62]], // Asus4
      [32, [38, 45, 50, 54]]  // D
    ],
    notes: [
      [0, 50, 0.50, 0.58, null], [2, 57, 0.40, 0.60, null], [3, 66, 0.54, 0.70, 'slide'], [5, 64, 0.42, 0.64, null], [6, 62, 0.46, 0.66, 'vib'],
      [8, 42, 0.46, 0.50, null], [10, 57, 0.42, 0.60, null],[11, 69, 0.54, 0.74, 'vib'],  [14, 66, 0.44, 0.66, null],
      [16, 43, 0.50, 0.52, null],[18, 55, 0.38, 0.58, null],[19, 62, 0.50, 0.68, 'slide'],[21, 59, 0.42, 0.62, null],[22, 57, 0.40, 0.60, null],
      [24, 45, 0.50, 0.52, null],[26, 57, 0.40, 0.60, null],[27, 64, 0.50, 0.68, null],   [29, 62, 0.44, 0.64, null],
      [32, 38, 0.56, 0.54, null],[33, 50, 0.38, 0.58, null],[34, 54, 0.44, 0.62, null],   [36, 62, 0.50, 0.70, 'vib'],
      [38, 74, 0.32, 0.82, 'harm']
    ],
    flute: [
      [9.0,  66, 2.6, 0.78],
      [25.0, 64, 2.2, 0.75],
      [33.0, 62, 3.4, 0.85]
    ]
  },

  // 4: Coastal Breeze Guitar Ballad (海风礁岸指弹, 4 bars)
  {
    id: 'coastal_guitar', style: 'guitar', bars: 4,
    chords: [
      [0,  [38, 45, 50, 54]], // D
      [8,  [47, 54, 57, 62]], // Bm7
      [16, [43, 50, 55, 57]], // G6
      [24, [45, 52, 57, 61]]  // A -> D
    ],
    notes: [
      [0, 38, 0.56, 0.44, null], [1, 50, 0.34, 0.46, null], [2, 57, 0.42, 0.52, null], [3, 66, 0.52, 0.62, null],
      [5, 62, 0.40, 0.56, null], [6, 57, 0.34, 0.48, null],
      [8, 47, 0.52, 0.42, null], [9, 54, 0.34, 0.46, null], [10, 62, 0.48, 0.58, 'slide'],[12, 66, 0.50, 0.62, 'vib'],
      [14, 62, 0.36, 0.52, null],
      [16, 43, 0.54, 0.42, null],[17, 50, 0.34, 0.46, null],[18, 59, 0.48, 0.58, null],  [20, 62, 0.46, 0.60, null],
      [22, 59, 0.38, 0.54, null],
      [24, 45, 0.50, 0.42, null],[25, 52, 0.34, 0.46, null],[26, 64, 0.48, 0.58, null],  [28, 38, 0.56, 0.44, null],
      [29, 54, 0.42, 0.54, null],[30, 62, 0.48, 0.62, 'vib']
    ],
    flute: [
      [17.0, 67, 2.2, 0.72],
      [26.0, 66, 2.8, 0.78]
    ]
  },

  // 5: Frozen Lake Crystalline Harmonics & Warm Cello (寒江独钓 · 冰湖空灵泛音, 3 bars)
  {
    id: 'ice_harmonics', style: 'harmonic', bars: 3,
    chords: [
      [0,  [38, 45, 54, 62]], // Dmaj
      [8,  [43, 50, 57, 66]], // Gmaj9
      [16, [38, 45, 52, 62]]  // Dadd9
    ],
    notes: [
      [0, 50, 0.42, 0.76, 'harm'], [2, 62, 0.38, 0.82, 'harm'], [4, 69, 0.44, 0.86, 'harm'], [6, 66, 0.40, 0.82, 'harm'],
      [8, 43, 0.44, 0.52, null],   [10, 62, 0.38, 0.80, 'harm'],[12, 74, 0.42, 0.88, 'harm'],[14, 69, 0.36, 0.82, 'harm'],
      [16, 38, 0.48, 0.50, null],  [18, 57, 0.36, 0.78, 'harm'],[20, 66, 0.42, 0.84, 'harm'],[22, 74, 0.36, 0.88, 'harm']
    ],
    flute: [
      [4.0, 74, 3.0, 0.62]
    ]
  },

  // 6: Moonlit Water Nocturne (月夜听水 · 夜钓静谧低吟, 3 bars)
  {
    id: 'moonlit_nocturne', style: 'guitar', bars: 3,
    chords: [
      [0,  [38, 45, 50, 54]], // D
      [8,  [43, 50, 55, 59]], // G
      [16, [38, 45, 52, 54]]  // Dadd9
    ],
    notes: [
      [0, 38, 0.46, 0.34, null], [2, 50, 0.34, 0.38, null], [4, 57, 0.42, 0.44, 'vib'], [7, 54, 0.32, 0.38, null],
      [8, 43, 0.44, 0.34, null], [10, 50, 0.32, 0.38, null],[12, 59, 0.40, 0.46, 'slide'],[15, 57, 0.30, 0.40, null],
      [16, 38, 0.48, 0.34, null],[18, 45, 0.34, 0.36, null],[20, 54, 0.42, 0.44, 'vib'], [22, 62, 0.28, 0.70, 'harm']
    ],
    flute: [
      [10.0, 62, 3.2, 0.64]
    ]
  }
];

export function createMusic() {
  const M = { mood: 'calm', target: 'calm', tension: 0, excite: 0, night: 0, on: true, vol: 0.4 };
  let A = null, bus = null, duckFilter = null, bodyBus = null, rev = null, padBus = null;
  let next = 0, beat = 0, bar = 0, timer = null, breathBuf = null;
  let padBanks = null, activePadBank = 0;
  let spotId = 'reservoir', curModeId = 'tai';

  // Calm phrase & breathing-rest state machine
  let calmPhase = 'play'; // 'play' | 'rest'
  let curTheme = THEMES[0], themeStep = 0, restUntil = 0, lastThemeIdx = -1;
  let winT = 0, lostT = 0;
  let nextWarmAt = 0, fightStartedAt = -1, fightFrames = 0, curtainActive = false;
  const deferredWarm = [];
  const deferredWarmKeys = new Set();

  function isCurtainActive() {
    if (curtainActive) return true;
    if (typeof document !== 'undefined') {
      const el = document.getElementById('curtain');
      if (el && el.classList.contains('on')) return true;
    }
    return false;
  }

  function ensureBreathBuf() {
    if (breathBuf || !A) return breathBuf;
    const len = A.sampleRate * 2;
    breathBuf = A.createBuffer(1, len, A.sampleRate);
    const d = breathBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99 * b0 + w * 0.12;
      b1 = 0.92 * b1 + w * 0.22;
      b2 = 0.65 * b2 + w * 0.35;
      d[i] = (b0 + b1 + b2 + w * 0.28) * 0.28;
    }
    return breathBuf;
  }

  function buildPadVoice(slotIdx, dIdx) {
    const isBassDefault = slotIdx < 2;
    const o = A.createOscillator();
    o.type = isBassDefault ? (dIdx === 0 ? 'sawtooth' : 'triangle') : 'sine';
    o.frequency.value = hz(isBassDefault ? (slotIdx === 0 ? 38 : 45) : 62);
    o.detune.value = isBassDefault ? (dIdx === 0 ? -3.5 : 3.5) : (dIdx === 0 ? -4.5 : 4.5);

    const bodyPeak = A.createBiquadFilter();
    bodyPeak.type = 'peaking';
    bodyPeak.frequency.value = isBassDefault ? 205 : 460;
    bodyPeak.Q.value = 1.65;
    bodyPeak.gain.value = 3.2;

    const lp = A.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = isBassDefault ? 510 : 1350;
    lp.Q.value = 0.45;

    const g = A.createGain();
    g.gain.value = 0;

    const pan = A.createStereoPanner ? A.createStereoPanner() : null;
    o.connect(bodyPeak); bodyPeak.connect(lp); lp.connect(g);
    if (pan) {
      const defaultPan = isBassDefault
        ? (dIdx ? 0.065 : -0.065)
        : finClamp((slotIdx - 3.5) * 0.11 + (dIdx ? 0.11 : -0.11), -0.32, 0.32, 0);
      pan.pan.value = defaultPan;
      g.connect(pan); pan.connect(padBus);
    } else {
      g.connect(padBus);
    }
    o.start();
    return { o, bodyPeak, lp, g, pan, curLevel: 0 };
  }

  function buildPadBanks() {
    const mkBank = () => {
      const voices = [];
      for (let idx = 0; idx < 6; idx++) {
        voices.push(buildPadVoice(idx, 0));
        voices.push(buildPadVoice(idx, 1));
      }
      return voices;
    };
    padBanks = [mkBank(), mkBank()];
    activePadBank = 0;
  }

  function init() {
    const a = audioCtx();
    if (!a || A) return !!A;
    A = a.ctx;
    bus = A.createGain();
    bus.gain.value = M.on ? M.vol : 0;

    // Dynamic mid-high sidechain ducking shelf/bell (850 Hz - 6 kHz, ducks up to -5.2 dB when
    // reel drag screams or taut fishing line slices/whistles so Foley stays crystal clear!)
    duckFilter = A.createBiquadFilter();
    duckFilter.type = 'highshelf';
    duckFilter.frequency.value = 880;
    duckFilter.gain.value = 0;

    // Steep 65 Hz sub-sonic cleanup so acoustic bass & cello stay tight and never muddy water thuds
    const hp1 = A.createBiquadFilter(); hp1.type = 'highpass'; hp1.frequency.value = 62; hp1.Q.value = 0.707;
    const hp2 = A.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 62; hp2.Q.value = 0.707;
    bus.connect(duckFilter);
    duckFilter.connect(hp1);
    hp1.connect(hp2);
    hp2.connect(a.master);

    // Warm lakeside / canyon acoustic convolution space:
    // Stereo-decorrelated early wood/water reflections + progressive humid-air LP + 125 Hz HP
    rev = A.createConvolver();
    const sr = A.sampleRate;
    const len = Math.floor(sr * 2.6), ir = A.createBuffer(2, len, sr);
    const tau = Math.PI * 2;
    const hpA = Math.exp(-tau * 125 / sr);
    const revTaps = [
      [[0.013, 0.42, 3400], [0.024, -0.31, 2850], [0.039, 0.23, 2250]],
      [[0.015, -0.40, 3320], [0.022, 0.32, 2920], [0.041, -0.22, 2180]]
    ];
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0, p0 = 0, env = 0, aLP = 0.5;
      for (let i = 0; i < len; i++) {
        if ((i & 31) === 0) {
          const v1 = 1 - i / len;
          const onset = i < 420 ? (0.5 - 0.5 * Math.cos(Math.PI * i / 420)) : 1;
          env = v1 * v1 * v1 * onset;
          const fc = 880 + 3600 * v1 * Math.sqrt(v1);
          aLP = Math.exp(-tau * fc / sr);
        }
        const w = Math.random() * 2 - 1;
        p0 = 0.88 * p0 + w * 0.28;
        lp = (1 - aLP) * ((p0 + w * 0.35) * env) + aLP * lp;
        d[i] = lp;
      }
      const tapN = Math.max(8, Math.floor(sr * 0.002));
      for (const [tS, amp, fTap] of revTaps[c]) {
        const i0 = Math.floor(tS * sr);
        const aT = Math.exp(-tau * fTap / sr);
        let yt = 0;
        for (let k = 0; k < tapN && i0 + k < len; k++) {
          const win = 0.5 - 0.5 * Math.cos(tau * k / tapN);
          yt = (1 - aT) * ((Math.random() * 2 - 1) * win * amp) + aT * yt;
          d[i0 + k] += yt;
        }
      }
      let yHP = 0, px = 0;
      for (let i = 0; i < len; i++) {
        const xi = d[i];
        yHP = hpA * (yHP + xi - px);
        px = xi;
        d[i] = yHP;
      }
    }
    rev.buffer = ir;
    const wet = A.createGain(); wet.gain.value = 0.32;
    rev.connect(wet); wet.connect(bus);

    // 4-Stage Cedar / Paulownia (雪松木 / 梧桐木) Acoustic Soundboard Body Formant Resonator Bank:
    // 108 Hz (Helmholtz cavity), 228 Hz (main top plate), 475 Hz (cross-grain wood), 960 Hz (bridge projection)
    const f108 = A.createBiquadFilter(); f108.type = 'peaking'; f108.frequency.value = 108; f108.Q.value = 2.4; f108.gain.value = 4.2;
    const f228 = A.createBiquadFilter(); f228.type = 'peaking'; f228.frequency.value = 228; f228.Q.value = 2.1; f228.gain.value = 3.6;
    const f475 = A.createBiquadFilter(); f475.type = 'peaking'; f475.frequency.value = 475; f475.Q.value = 1.9; f475.gain.value = 2.8;
    const f960 = A.createBiquadFilter(); f960.type = 'peaking'; f960.frequency.value = 960; f960.Q.value = 1.6; f960.gain.value = 2.1;
    const bodyWarmLP = A.createBiquadFilter(); bodyWarmLP.type = 'lowpass'; bodyWarmLP.frequency.value = 5400; bodyWarmLP.Q.value = 0.55;

    bodyBus = A.createGain(); bodyBus.gain.value = 1.0;
    const bodyRevSend = A.createGain(); bodyRevSend.gain.value = 0.42;
    bodyBus.connect(f108); f108.connect(f228); f228.connect(f475); f475.connect(f960); f960.connect(bodyWarmLP);
    bodyWarmLP.connect(bus);
    bodyWarmLP.connect(bodyRevSend); bodyRevSend.connect(rev);

    padBus = A.createGain(); padBus.gain.value = 0;
    padBus.connect(bus);
    const padRev = A.createGain(); padRev.gain.value = 0.48;
    padBus.connect(padRev); padRev.connect(rev);

    buildPadBanks();
    // Seed 1 crisp reference pipa note immediately (~0.35ms) so borrowPluckSample is ready at t = 0
    pluckBuffer(62, 'pipa');
    pickNextTheme(true);
    nextWarmAt = 0;
    const syncSchedule = () => {
      clearInterval(timer);
      timer = document.hidden ? null : setInterval(schedule, 75);
    };
    document.addEventListener('visibilitychange', syncSchedule);
    syncSchedule();
    return true;
  }

  /* Select the poetic theme best matching current spot, fishing mode, and time of day */
  function pickNextTheme(initial = false) {
    let pool;
    if (spotId === 'ice' || curModeId === 'ice') {
      pool = [5, 0, 6];
    } else if (M.night > 0.55) {
      pool = [6, 0, 1, 5];
    } else if (spotId === 'stream' || spotId === 'coast' || spotId === 'harbor' || curModeId === 'fly' || curModeId === 'sea') {
      pool = [0, 2, 4, 3];
    } else if (spotId === 'villa' || spotId === 'reservoir' || spotId === 'surge' || curModeId === 'tai') {
      pool = [1, 3, 0, 2];
    } else {
      pool = [0, 1, 2, 3, 4];
    }
    let idx = pool[Math.floor(Math.random() * pool.length)];
    if (!initial && pool.length > 1 && idx === lastThemeIdx) {
      idx = pool[(pool.indexOf(idx) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
    }
    lastThemeIdx = idx;
    curTheme = THEMES[idx] || THEMES[0];
    themeStep = 0;
    calmPhase = 'play';
  }

  /* Physical Plucked String Synthesis:
     - Pluck-position comb filter + flesh fingerpad softness lowpass;
     - 3-formant Paulownia (古筝兰考桐木) / Aged Cedar (红雪松木吉他) / Rosewood-Wutong (琵琶)
       soundboard body impulse shaping on both the excitation ring and top-plate onset knock;
     - 1st-order allpass string stiffness dispersion inside the Karplus-Strong loop (exact phase-delay
       compensated at f0 so strings stay 100% concert-tuned while upper partials shimmer with lifelike warmth);
     - variant 'harm': pure bell-like natural string harmonic ("泛音"). */
  const WOOD_BODY_MODES = {
    guzheng: [[195, 2.2, 0.34], [515, 2.7, 0.42], [1420, 3.1, 0.30]],
    guitar:  [[112, 2.1, 0.38], [242, 2.5, 0.40], [685,  2.4, 0.28]],
    pipa:    [[260, 2.2, 0.28], [740, 2.9, 0.38], [1880, 3.2, 0.30]]
  };
  function biquadBPF(src, sr, f0, q, circular = false) {
    const n = src.length, dst = new Float32Array(n);
    const w0 = 2 * Math.PI * clamp(f0, 40, sr * 0.42) / sr;
    const alpha = Math.sin(w0) / (2 * Math.max(0.4, q));
    const invA0 = 1 / (1 + alpha);
    const b0 = alpha * invA0;
    const a1 = -2 * Math.cos(w0) * invA0;
    const a2 = (1 - alpha) * invA0;
    let x1 = circular ? src[n - 1] : 0, x2 = circular ? src[Math.max(0, n - 2)] : 0;
    let y1 = 0, y2 = 0;
    const passes = circular ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) {
        const x0 = src[i];
        const y0 = b0 * (x0 - x2) - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x0; y2 = y1; y1 = y0;
        if (p === passes - 1) dst[i] = y0;
      }
    }
    return dst;
  }

  const plucks = new Map();
  function pluckBuffer(mRaw, variant = 'guitar') {
    const m = Math.round(finClamp(mRaw, 32, 92, 50));
    const key = `${m}|${variant}`;
    if (plucks.has(key)) return plucks.get(key);

    const sr = A.sampleRate, f = hz(m);
    const durS = variant === 'pipa' ? 1.1 : (m < 48 ? 3.4 : 2.8);
    const len = Math.floor(sr * durS);
    const buf = A.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    if (variant === 'harm') {
      // Natural flautando string harmonic: pure fundamental + soft octave + whisper 3rd partial chime
      const w1 = 2 * Math.PI * f / sr;
      const w2 = 2 * Math.PI * (f * 2.0012) / sr;
      const w3 = 2 * Math.PI * Math.min(sr * 0.42, f * 3.003) / sr;
      const tau = 1.48 - clamp((m - 50) * 0.012, 0, 0.55);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const att = i < 200 ? (0.5 - 0.5 * Math.cos(Math.PI * i / 200)) : 1;
        const env = att * Math.exp(-t / Math.max(0.35, tau));
        out[i] = env * (
          0.75 * Math.sin(w1 * i)
          + 0.19 * Math.sin(w2 * i) * Math.exp(-t * 2.3)
          + 0.052 * Math.sin(w3 * i) * Math.exp(-t * 4.6)
        );
      }
      for (let i = 0; i < 1600 && i < len; i++) out[len - 1 - i] *= i / 1600;
      plucks.set(key, buf);
      return buf;
    }

    // Damping & 1st-order allpass string stiffness dispersion parameters:
    // apC < 0 shortens phase delay slightly at upper partials -> authentic silk/steel/bronze string shimmer!
    const rt60 = variant === 'pipa'
      ? clamp(1.55 - (m - 50) * 0.018, 0.65, 1.9)
      : clamp(2.90 - (m - 45) * 0.024, 1.18, 3.30);
    const decay = Math.pow(0.001, 1 / Math.max(20, f * rt60));
    const dampMix = variant === 'guitar'
      ? clamp(0.45 - (m - 50) * 0.004, 0.27, 0.53)
      : variant === 'guzheng'
        ? clamp(0.31 - (m - 50) * 0.003, 0.18, 0.39)
        : 0.23;
    const apC = variant === 'guzheng'
      ? -clamp(0.32 - (m - 48) * 0.0035, 0.14, 0.34)
      : variant === 'pipa'
        ? -clamp(0.26 - (m - 50) * 0.003, 0.12, 0.28)
        : -clamp(0.22 - (m - 45) * 0.0028, 0.10, 0.25);

    // Exact phase-delay compensation at w0 for both loop lowpass and dispersion allpass
    const w0 = 2 * Math.PI * f / sr;
    const cosW = Math.cos(w0), sinW = Math.sin(w0);
    const dLP = Math.atan2(dampMix * sinW, (1 - dampMix) + dampMix * cosW) / w0;
    const numRe = apC + cosW, numIm = -sinW;
    const denRe = 1 + apC * cosW, denIm = -apC * sinW;
    let phiAP = Math.atan2(numIm * denRe - numRe * denIm, numRe * denRe + numIm * denIm);
    if (phiAP > 0) phiAP -= 2 * Math.PI;
    const dAP = -phiAP / w0;

    const P = Math.max(2.05, sr / f - dLP - dAP);
    const N = Math.max(2, Math.floor(P));
    const frac = clamp(P - N, 0, 0.9999);
    const L = N + 1;

    //Deterministic-ish warm excitation seed
    const raw = new Float32Array(L);
    for (let i = 0; i < L; i++) raw[i] = Math.random() * 2 - 1;

    // 1) Pluck-Position Comb Filter: notches harmonics at the finger contact point along the string
    const pluckPos = variant === 'guitar' ? 0.19 : variant === 'guzheng' ? 0.125 : 0.095;
    const combD = Math.max(1, Math.min(L - 1, Math.floor(L * pluckPos)));
    const ring = new Float32Array(L);
    for (let i = 0; i < L; i++) {
      const u = i / L;
      const triSlope = u < pluckPos ? (u / pluckPos) : ((1 - u) / Math.max(0.05, 1 - pluckPos));
      ring[i] = (raw[i] - 0.86 * raw[(i - combD + L) % L]) * 0.62 + (triSlope - 0.5) * 0.55;
    }

    // 2) Flesh Fingerpad Softness Lowpass (eliminates harsh white-noise static burst!)
    const softAlpha = variant === 'guitar' ? 0.55 : variant === 'guzheng' ? 0.35 : 0.23;
    const passes = variant === 'guitar' ? 3 : 2;
    for (let pass = 0; pass < passes; pass++) {
      let py = ring[L - 1];
      for (let i = 0; i < L; i++) {
        py = (1 - softAlpha) * ring[i] + softAlpha * py;
        ring[i] = py;
      }
    }

    // 3) 3-Formant Paulownia / Aged Cedar Soundboard Body Shaping on the Excitation Ring
    const woodModes = WOOD_BODY_MODES[variant] || WOOD_BODY_MODES.guitar;
    const bodyRing = new Float32Array(L);
    for (const [fMode, qMode, gMode] of woodModes) {
      const shaped = biquadBPF(ring, sr, fMode, qMode, true);
      for (let i = 0; i < L; i++) bodyRing[i] += shaped[i] * gMode;
    }
    for (let i = 0; i < L; i++) ring[i] = ring[i] * 0.68 + bodyRing[i] * 0.48;

    // Remove DC strictly so notes never thump or drift
    let mean = 0;
    for (let i = 0; i < L; i++) mean += ring[i];
    mean /= L;
    let peakExc = 0;
    for (let i = 0; i < L; i++) {
      ring[i] -= mean;
      peakExc = Math.max(peakExc, Math.abs(ring[i]));
    }
    if (peakExc > 1e-5) {
      const normK = 0.84 / peakExc;
      for (let i = 0; i < L; i++) ring[i] *= normK;
    }

    // 4) Dispersive Karplus-Strong waveguide loop (exact P = N + frac delay + 1st-order stiffness allpass)
    let idx = 0, prev = 0, apPrevX = 0, apPrevY = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx], b = ring[(idx + 1) % L];
      const v = b * (1 - frac) + a * frac;
      const yLP = ((1 - dampMix) * v + dampMix * prev) * decay;
      prev = v;
      const yAP = apC * (yLP - apPrevY) + apPrevX;
      apPrevX = yLP;
      apPrevY = yAP;
      ring[idx] = yAP;
      out[i] = v;
      idx = (idx + 1) % L;
    }

    // 5) Subtle 3-formant wooden soundboard bridge knock impulse (~12 ms paulownia/cedar top-plate bloom)
    const knockLen = Math.min(len, Math.floor(sr * 0.014));
    const knockExc = new Float32Array(knockLen);
    const pulseW = Math.max(6, Math.floor(sr * (variant === 'guitar' ? 0.0024 : 0.0016)));
    for (let i = 0; i < pulseW && i < knockLen; i++) {
      knockExc[i] = Math.sin(Math.PI * i / pulseW) * (0.75 + 0.25 * (Math.random() * 2 - 1));
    }
    const knockScale = variant === 'guitar' ? 0.13 : variant === 'guzheng' ? 0.11 : 0.09;
    for (const [fMode, qMode, gMode] of woodModes) {
      const resK = biquadBPF(knockExc, sr, fMode, qMode * 1.15, false);
      for (let i = 0; i < knockLen; i++) out[i] += resK[i] * gMode * knockScale;
    }

    // Smooth flesh-pad attack & clean tail fade
    const attSamples = variant === 'guitar' ? 88 : 52;
    for (let i = 0; i < attSamples && i < len; i++) out[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / attSamples);
    for (let i = 0; i < 2000 && i < len; i++) out[len - 1 - i] *= i / 2000;
    plucks.set(key, buf);
    return buf;
  }

  function queueWarmNote(mRaw, variant) {
    const m = Math.round(finClamp(mRaw, 32, 92, 50));
    const key = `${m}|${variant}`;
    if (plucks.has(key) || deferredWarmKeys.has(key)) return;
    deferredWarmKeys.add(key);
    deferredWarm.push([m, variant]);
  }

  function fallbackVariants(style) {
    if (style === 'pipa') return ['pipa', 'guitar', 'guzheng', 'harm'];
    if (style === 'guzheng') return ['guzheng', 'guitar', 'harm', 'pipa'];
    if (style === 'harm') return ['harm', 'guzheng', 'guitar'];
    return ['guitar', 'guzheng', 'harm', 'pipa'];
  }

  function nearestCachedPluck(m, style) {
    let best = null;
    let bestDist = Infinity;
    for (const [key, buffer] of plucks.entries()) {
      const [mk, st] = key.split('|');
      if (st !== style) continue;
      const midi = Number(mk);
      const dist = Math.abs(midi - m);
      if (dist < bestDist) {
        best = { midi, buffer, style };
        bestDist = dist;
        if (dist === 0) break;
      }
    }
    return best;
  }

  function borrowPluckSample(mRaw, style) {
    const m = Math.round(finClamp(mRaw, 32, 92, 50));
    const key = `${m}|${style}`;
    const direct = plucks.get(key);
    if (direct) return { buffer: direct, rate: 1 };
    queueWarmNote(m, style);
    for (const variant of fallbackVariants(style)) {
      const hit = nearestCachedPluck(m, variant);
      if (hit) return { buffer: hit.buffer, rate: Math.pow(2, (m - hit.midi) / 12) };
    }
    return null;
  }

  /* Natural acoustic stage stereo image:
     - Low bass strings (m < 48): warmly centered -0.08..+0.08
     - Mid register strings (48 <= m < 64): wooden body spread -0.22..+0.22
     - High harmonics / upper guzheng (m >= 64 or 'harm'): airy stereo bloom -0.32..+0.32 */
  let highPanFlip = 1;
  function acousticStagePan(m, activeStyle) {
    if (m < 48 && activeStyle !== 'harm') {
      return finClamp(((m - 41) / 7) * 0.055 + (Math.random() - 0.5) * 0.04, -0.08, 0.08, 0);
    }
    if (m < 64 && activeStyle !== 'harm') {
      return finClamp(((m - 55.5) / 8.5) * 0.18 + (Math.random() - 0.5) * 0.06, -0.22, 0.22, 0);
    }
    highPanFlip = -highPanFlip;
    const baseAir = activeStyle === 'guzheng'
      ? ((m - 66) / 14) * 0.22 + highPanFlip * 0.09
      : highPanFlip * (0.18 + Math.min(0.11, (m - 62) * 0.008));
    return finClamp(baseAir + (Math.random() - 0.5) * 0.05, -0.32, 0.32, 0);
  }

  /* Trigger an expressive plucked note through the 4-stage wooden body resonator bank,
     with optional Guzheng/Guitar grace bend (滑音) or left-hand string vibrato (吟揉) */
  function pluck(mRaw, tRaw, velRaw = 0.5, brightRaw = 0.6, { style = null, ornament = null } = {}) {
    if (!A || !bodyBus) return;
    const m = Math.round(finClamp(mRaw, 32, 90, 50));
    const t = Math.max(A.currentTime, fin(tRaw, A.currentTime));
    const vel = finClamp(velRaw, 0.02, 1.2, 0.45);
    const bright = finClamp(brightRaw, 0.05, 1.0, 0.55);

    const activeStyle = ornament === 'harm'
      ? 'harm'
      : (style || (curTheme && M.mood === 'calm' ? (curTheme.style === 'harmonic' ? (m >= 58 ? 'harm' : 'guitar') : curTheme.style) : 'guitar'));
    const sample = borrowPluckSample(m, activeStyle);
    if (!sample) return;

    const src = A.createBufferSource();
    src.buffer = sample.buffer;

    // Subtle human micro-tuning & Guzheng 吟揉微滑音 (Pitch Vibrato & Grace Bend)
    let vibOsc = null, vibGain = null;
    const noteRate = sample.rate * (1 + (Math.random() - 0.5) * 0.0024);
    const orn = ornament || (activeStyle === 'guzheng' && m >= 62 && Math.random() < 0.32 ? (Math.random() < 0.45 ? 'slide' : 'vib') : null);

    if (orn === 'slide' && activeStyle !== 'harm') {
      // Expressive upward grace bend (-105 cents -> 0 over ~105 ms)
      const startRate = noteRate * (activeStyle === 'guzheng' ? 0.938 : 0.956);
      src.playbackRate.setValueAtTime(startRate, t);
      src.playbackRate.exponentialRampToValueAtTime(noteRate, t + (activeStyle === 'guzheng' ? 0.115 : 0.085));
    } else {
      src.playbackRate.setValueAtTime(noteRate, t);
    }

    if (orn === 'vib' && m >= 57 && activeStyle !== 'harm') {
      vibOsc = A.createOscillator();
      vibOsc.type = 'sine';
      vibOsc.frequency.value = activeStyle === 'guzheng' ? 4.65 : 4.2;
      vibGain = A.createGain();
      const depth = noteRate * (activeStyle === 'guzheng' ? 0.0082 : 0.0042);
      vibGain.gain.setValueAtTime(0.0001, t);
      vibGain.gain.linearRampToValueAtTime(0.0001, t + 0.18);
      vibGain.gain.linearRampToValueAtTime(depth, t + 0.42);
      vibGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.85);
      vibOsc.connect(vibGain);
      vibGain.connect(src.playbackRate);
      vibOsc.start(t);
      vibOsc.stop(t + 2.0);
    }

    const lp = A.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = finClamp(1450 + bright * 3800 + vel * 900, 800, 6800, 3200);
    lp.Q.value = 0.55;

    const out = A.createGain();
    out.gain.value = vel * (activeStyle === 'harm' ? 0.24 : activeStyle === 'pipa' ? 0.27 : 0.30);

    const pan = A.createStereoPanner ? A.createStereoPanner() : null;
    src.connect(lp); lp.connect(out);
    if (pan) {
      pan.pan.value = acousticStagePan(m, activeStyle);
      out.connect(pan);
      pan.connect(bodyBus);
    } else {
      out.connect(bodyBus);
    }

    src.onended = () => {
      try {
        src.disconnect(); lp.disconnect(); out.disconnect();
        if (pan) pan.disconnect();
        if (vibOsc) vibOsc.disconnect();
        if (vibGain) vibGain.disconnect();
      } catch (_) {}
    };
    src.start(t);
  }

  /* Pipa / Acoustic Guitar rapid tremolo roll ("切分轮指驱动") for thrilling big-fish fights */
  function tremoloRoll(mRaw, tRaw, stepDur, vel = 0.36, bright = 0.72) {
    const strokes = 4;
    const dtS = Math.max(0.028, (stepDur * 0.88) / strokes);
    for (let k = 0; k < strokes; k++) {
      const accent = k === 0 ? 1.0 : (0.62 + 0.12 * (k % 2));
      pluck(mRaw, tRaw + k * dtS, vel * accent, bright * (k === 0 ? 1 : 0.88), { style: 'pipa' });
    }
  }

  /* Dongxiao / Bamboo Flute (紫竹洞箫):
     Onset embouchure chiff + warm bamboo bore harmonics + delayed diaphragmatic vibrato */
  function flute(mRaw, tRaw, durRaw, levelK = 0.85) {
    if (!A || !bus) return;
    const m = finClamp(mRaw, 48, 86, 66);
    const t = Math.max(A.currentTime, fin(tRaw, A.currentTime));
    const dur = finClamp(durRaw, 0.5, 6.0, 2.2);
    const f0 = hz(m);
    const lv = finClamp(levelK, 0.15, 1.25, 0.85);

    // Warm bamboo bore: fundamental + soft 2nd & 3rd cylindrical harmonics
    const o1 = A.createOscillator(); o1.type = 'sine'; o1.frequency.setValueAtTime(f0 * 0.992, t);
    o1.frequency.exponentialRampToValueAtTime(f0, t + 0.09); // subtle breath pitch settle
    const o2 = A.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(f0 * 2.0, t);
    const o3 = A.createOscillator(); o3.type = 'triangle'; o3.frequency.setValueAtTime(f0 * 3.0, t);

    const g2 = A.createGain(); g2.gain.value = 0.16;
    const g3 = A.createGain(); g3.gain.value = 0.045;
    const boreLP = A.createBiquadFilter(); boreLP.type = 'lowpass'; boreLP.frequency.value = Math.min(3600, f0 * 3.6);

    // Delayed abdominal vibrato (腹式气息颤音) blooming smoothly after 0.34 s
    const vib = A.createOscillator(); vib.type = 'sine'; vib.frequency.value = 4.65;
    const vg = A.createGain();
    vg.gain.setValueAtTime(0.0001, t);
    vg.gain.linearRampToValueAtTime(0.0001, t + Math.min(0.32, dur * 0.25));
    vg.gain.linearRampToValueAtTime(f0 * 0.0078, t + Math.min(0.75, dur * 0.55));
    vg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    vib.connect(vg); vg.connect(o1.frequency);

    const gTone = A.createGain();
    const pk = 0.072 * lv;
    gTone.gain.setValueAtTime(0.0001, t);
    gTone.gain.exponentialRampToValueAtTime(pk, t + Math.min(0.24, dur * 0.28));
    gTone.gain.setValueAtTime(pk * 0.88, t + dur * 0.68);
    gTone.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    // Bamboo breath noise + onset embouchure chiff ("气声吹口音")
    ensureBreathBuf();
    const nb = A.createBufferSource(); nb.buffer = breathBuf; nb.loop = true;
    const bpAir = A.createBiquadFilter(); bpAir.type = 'bandpass'; bpAir.frequency.value = Math.min(5200, f0 * 2.05); bpAir.Q.value = 2.8;
    const ng = A.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.022 * lv, t + 0.032); // crisp soft onset chiff
    ng.gain.exponentialRampToValueAtTime(0.0085 * lv, t + 0.16); // settles into gentle breath
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const pan = A.createStereoPanner ? A.createStereoPanner() : null;
    const revSend = A.createGain(); revSend.gain.value = 0.58;

    o1.connect(boreLP);
    o2.connect(g2); g2.connect(boreLP);
    o3.connect(g3); g3.connect(boreLP);
    boreLP.connect(gTone);
    nb.connect(bpAir); bpAir.connect(ng);

    if (pan) {
      pan.pan.value = finClamp((Math.random() < 0.72 ? 1 : -1) * rand(0.24, 0.32), -0.32, 0.32, 0.28);
      gTone.connect(pan); ng.connect(pan);
      pan.connect(bus); pan.connect(revSend); revSend.connect(rev);
    } else {
      gTone.connect(bus); ng.connect(bus);
      gTone.connect(revSend); revSend.connect(rev);
    }

    const stopAt = t + dur + 0.08;
    o1.start(t); o2.start(t); o3.start(t); vib.start(t); nb.start(t, Math.random() * 1.5);
    o1.stop(stopAt); o2.stop(stopAt); o3.stop(stopAt); vib.stop(stopAt); nb.stop(stopAt);
  }

  /* Restrained fight pulse: ghosted fingerpicked string accents, never a low drum thud */
  function drum(tRaw, velRaw = 0.55, low = true, noteRaw = ROOT) {
    const t = Math.max(A ? A.currentTime : 0, fin(tRaw, 0));
    const vel = finClamp(velRaw, 0.04, 1.1, 0.5);
    const note = finClamp(noteRaw, 34, 86, ROOT);
    const style = low ? 'guitar' : 'pipa';
    const baseVel = low ? (0.045 + vel * 0.075) : (0.038 + vel * 0.060);
    const bright = low ? (0.18 + vel * 0.12) : (0.30 + vel * 0.18);
    pluck(note, t, baseVel, bright, { style });
    if (vel > 0.10) {
      const answer = low ? Math.min(note + 12, 74) : Math.min(note + 7, 84);
      pluck(answer, t + (low ? 0.020 : 0.016), baseVel * (low ? 0.62 : 0.74), bright + (low ? 0.08 : 0.12), {
        style: low ? 'guitar' : 'pipa',
        ornament: low ? null : 'slide'
      });
    }
  }

  /* Warm Bowed Cello & Natural Harmonics Ensemble Pad (大提琴温暖铺底 + 柔和弦乐泛音, zero mud!):
     Crossfades between two persistent 12-voice pad banks so switching moods or chords
     allocates ZERO OscillatorNodes / BiquadFilters / GainNodes / StereoPannerNodes! */
  function setPad(notes, levelRaw, whenRaw, { brightCello = false } = {}) {
    if (!A || !padBus || !padBanks) return;
    const when = Math.max(A.currentTime, fin(whenRaw, A.currentTime));
    const level = finClamp(levelRaw, 0.001, 0.25, 0.045);

    const outBank = padBanks[activePadBank];
    for (let i = 0; i < outBank.length; i++) {
      const p = outBank[i];
      if (p.curLevel > 0) {
        p.g.gain.setTargetAtTime(0, when, 1.35);
        p.curLevel = 0;
      }
    }

    activePadBank ^= 1;
    const inBank = padBanks[activePadBank];
    const nNotes = Math.min(6, Array.isArray(notes) ? notes.length : 0);

    for (let idx = 0; idx < 6; idx++) {
      if (idx >= nNotes) {
        for (let dIdx = 0; dIdx < 2; dIdx++) {
          const v = inBank[idx * 2 + dIdx];
          v.g.gain.setTargetAtTime(0, when, 0.35);
          v.curLevel = 0;
        }
        continue;
      }
      const m = finClamp(notes[idx], 34, 84, 50);
      const isBassCello = idx < 2 || m <= 52;
      const detunes = isBassCello ? [-3.5, 3.5] : [-4.5, 4.5];
      const noteM = isBassCello ? Math.max(38, m) : m + 12;
      const targetFreq = hz(noteM);
      const peakFreq = isBassCello ? 205 : 460;
      const lpFreq = isBassCello ? (brightCello ? 680 : 510) : 1350;

      for (let dIdx = 0; dIdx < 2; dIdx++) {
        const v = inBank[idx * 2 + dIdx];
        const wantType = isBassCello ? (dIdx === 0 ? 'sawtooth' : 'triangle') : 'sine';
        if (v.o.type !== wantType && v.curLevel < 0.002) {
          v.o.type = wantType;
        }
        v.o.frequency.setTargetAtTime(targetFreq, when, 0.024);
        v.o.detune.setTargetAtTime(detunes[dIdx], when, 0.024);
        v.bodyPeak.frequency.setTargetAtTime(peakFreq, when, 0.05);
        v.lp.frequency.setTargetAtTime(lpFreq, when, 0.06);
        if (v.pan) {
          const panVal = isBassCello
            ? (dIdx ? 0.065 : -0.065)
            : finClamp((idx - 3.5) * 0.11 + (dIdx ? 0.11 : -0.11), -0.32, 0.32, 0);
          v.pan.pan.setTargetAtTime(panVal, when, 0.05);
        }
        const voiceLv = level * (isBassCello ? (dIdx === 0 ? 0.52 : 0.72) : 0.36);
        v.g.gain.setTargetAtTime(voiceLv, when, 1.65);
        v.curLevel = voiceLv;
      }
    }
  }

  function scaleNote(scale, deg, oct = 0) {
    const n = scale.length;
    const o = Math.floor(deg / n);
    return ROOT + scale[((deg % n) + n) % n] + 12 * (o + oct);
  }

  /* Pre-warm fight ('pipa' FIRST!) + calm pluck buffers gradually during curtain & idle frames */
  let warmIdx = 0;
  const warmCatalog = new Set();
  const WARM_NOTES = [];
  const addWarmNote = (mRaw, style) => {
    const m = Math.round(finClamp(mRaw, 32, 92, 50));
    const key = `${m}|${style}`;
    if (warmCatalog.has(key)) return;
    warmCatalog.add(key);
    WARM_NOTES.push([m, style]);
  };
  // 1) Critical fight 'pipa' scale notes FIRST so big-fish hookup & tremolo rolls are cached within < 0.8s!
  for (let d = -2; d <= 14; d++) addWarmNote(scaleNote(MIN, d, 0), 'pipa');
  // 2) Fight bass/guitar roots & minor accompaniment notes next
  for (const m of [34, 38, 43, 45, 46, 50, 55, 57]) addWarmNote(m, 'guitar');
  for (let d = -2; d <= 12; d++) {
    addWarmNote(scaleNote(MIN, d, 0), 'guitar');
    addWarmNote(scaleNote(MIN, d, 0), 'guzheng');
    if (d >= 0 && d <= 8) addWarmNote(scaleNote(MIN, d, 1), 'harm');
  }
  // 3) Calm pentatonic & authored theme notes
  for (const st of ['guitar', 'guzheng']) {
    for (let d = -6; d <= 14; d++) addWarmNote(scaleNote(MAJ, d, 0), st);
  }
  for (const theme of THEMES) {
    for (const note of theme.notes || []) {
      const [, midi, , , orn] = note;
      const st = theme.style === 'harmonic' ? (orn === 'harm' ? 'harm' : 'guitar') : theme.style;
      addWarmNote(midi, st);
    }
  }

  function pickNextWarmItem() {
    while (deferredWarm.length > 0) {
      const cand = deferredWarm.shift();
      deferredWarmKeys.delete(`${cand[0]}|${cand[1]}`);
      if (!plucks.has(`${cand[0]}|${cand[1]}`)) return cand;
    }
    while (warmIdx < WARM_NOTES.length) {
      const cand = WARM_NOTES[warmIdx++];
      if (!plucks.has(`${cand[0]}|${cand[1]}`)) return cand;
    }
    return null;
  }

  function warmOneNote(now) {
    const inCurtain = isCurtainActive();
    const maxBatch = inCurtain ? 2 : 1;
    let built = 0;
    for (let k = 0; k < maxBatch; k++) {
      const item = pickNextWarmItem();
      if (!item) break;
      pluckBuffer(item[0], item[1]);
      built++;
    }
    if (!built && !breathBuf && A) {
      ensureBreathBuf();
      built = 1;
    }
    if (built > 0) {
      nextWarmAt = now + (inCurtain ? 0.045 : 0.09);
    }
  }

  /* Radiant `win` flourish: wide Cello open-chord bloom + sparkling natural harmonic arpeggio (ZERO gong!) */
  const WIN_ARP = [
    [38, 0.62, 0.52, 'guitar'], // D2 warm bass root
    [45, 0.52, 0.56, 'guitar'], // A2 fifth
    [50, 0.54, 0.62, 'guzheng'],// D3
    [57, 0.52, 0.68, 'guzheng'],// A3
    [62, 0.56, 0.72, 'guzheng'],// D4
    [64, 0.52, 0.76, 'guzheng'],// E4 (9th warmth)
    [66, 0.60, 0.80, 'guzheng'],// F#4 (major 3rd bloom)
    [69, 0.54, 0.84, 'harm'],   // A4 crystalline harmonic
    [74, 0.58, 0.90, 'harm'],   // D5 bell harmonic
    [78, 0.46, 0.92, 'harm']    // F#5 sunlit crown harmonic
  ];

  function sink(t) {
    if (!A || !bus) return;
    const o = A.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(hz(ROOT - 12), t);
    o.frequency.exponentialRampToValueAtTime(hz(ROOT - 14), t + 1.8);
    const f = A.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(520, t);
    f.frequency.exponentialRampToValueAtTime(160, t + 2.0);
    const g = A.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(f); f.connect(g); g.connect(bus); g.connect(rev);
    o.start(t); o.stop(t + 2.3);
  }

  function schedule() {
    if (document.hidden || !A || A.state !== 'running') return;
    const now = A.currentTime;
    const hookOnsetGuard = (M.mood === 'fight' || M.target === 'fight')
      && (fightFrames < 8 || (fightStartedAt >= 0 && (now - fightStartedAt) < 0.5));
    if (now >= nextWarmAt && !hookOnsetGuard && M.mood !== 'fight' && M.target !== 'fight') {
      warmOneNote(now);
    }
    if (next < now) next = now + 0.04;

    // Seamless state-driven mood transitions
    if (M.mood !== M.target) {
      const prevMood = M.mood;
      M.mood = M.target;
      bar = 0; beat = 0;

      if (M.mood === 'calm') {
        pickNextTheme(prevMood === 'calm');
        // After a fight/win/bite, give a brief gentle 2.5s breath before starting the next phrase
        if (prevMood !== 'calm') {
          calmPhase = 'rest';
          restUntil = now + rand(2.2, 4.0);
        }
        padBus.gain.setTargetAtTime(M.night > 0.5 ? 0.055 : 0.082, now, 1.8);
        setPad([38, 45, 50, 54], 0.046, now);
      } else if (M.mood === 'bite') {
        // Tianyuan Deng Gang "black-float breath-hold": instant hush (-9 dB on bus + pad fade)
        padBus.gain.setTargetAtTime(0.016, now, 0.22);
        setPad([38, 45], 0.028, now);
      } else if (M.mood === 'fight') {
        fightStartedAt = now;
        fightFrames = 0;
        padBus.gain.setTargetAtTime(0.062, now, 0.45);
        setPad([38, 45, 50, 53], 0.048, now, { brightCello: true });
      } else if (M.mood === 'win') {
        winT = 0;
        padBus.gain.setTargetAtTime(0.115, now, 0.28);
        // Wide, noble Cello & Viola Dadd9/Dmaj chord bloom!
        setPad([38, 45, 50, 54, 62, 66], 0.058, now, { brightCello: true });
        flute(66, now + 0.36, 2.8, 0.82); // soaring warm bamboo flute blessing
      } else if (M.mood === 'lost') {
        lostT = 0;
        padBus.gain.setTargetAtTime(0.036, now, 0.7);
        setPad([38, 41, 45], 0.038, now);
        sink(now);
      }
    }

    let loopGuard = 0;
    while (next < now + 0.24 && loopGuard++ < 16) {
      const t = next;

      if (M.mood === 'calm') {
        const bpm = M.night > 0.5 ? 52 : (curTheme.style === 'harmonic' ? 54 : 62);
        const spb = 60 / bpm / 2; // eighth-note grid

        if (calmPhase === 'rest') {
          // Pure RDR2 / Breath of the Wild outdoor nature breathing silence (6 ~ 12 seconds)!
          if (t >= restUntil) {
            pickNextTheme(false);
            padBus.gain.setTargetAtTime(M.night > 0.5 ? 0.055 : 0.082, t, 1.9);
          } else {
            next += 0.25;
            continue;
          }
        }

        const totalSteps = curTheme.bars * 8;
        const regShift = M.night > 0.65 && curTheme.style !== 'harmonic' ? -12 : 0;

        // Trigger chord changes smoothly on the bowed Cello & Harmonics pad
        if (curTheme.chords) {
          for (let ci = 0; ci < curTheme.chords.length; ci++) {
            if (curTheme.chords[ci][0] === themeStep) {
              setPad(curTheme.chords[ci][1], M.night > 0.5 ? 0.038 : 0.048, t);
            }
          }
        }

        // Trigger authored melody & fingerpicked accompaniment notes with humanized micro-rubato
        // (±6-14 ms expressive breath, gentle phrase-end ritardando, and rolled multi-string chords)
        const velNight = M.night > 0.5 ? 0.78 : 1.0;
        const phraseProg = themeStep / Math.max(1, totalSteps);
        const barBreath = Math.sin(Math.PI * 2 * ((themeStep % 8) / 8)) * 0.0055;
        const tailRit = themeStep >= totalSteps - 4 ? (themeStep - (totalSteps - 4) + 1) * 0.0042 : 0;
        const stepNotes = [];
        for (let ni = 0; ni < curTheme.notes.length; ni++) {
          if (curTheme.notes[ni][0] === themeStep) stepNotes.push(curTheme.notes[ni]);
        }
        if (stepNotes.length > 1) stepNotes.sort((a, b) => a[1] - b[1]);
        for (let k = 0; k < stepNotes.length; k++) {
          const [st, mNote, vel, br, orn] = stepNotes[k];
          const noteM = mNote >= 52 ? mNote + regShift : mNote;
          const rollOff = k * rand(0.011, 0.015); // gentle thumb-to-finger acoustic chord roll
          const microRubato = orn
            ? rand(0.007, 0.014)
            : (st % 2 === 1 ? rand(0.006, 0.0135) : rand(-0.006, 0.009));
          const humanT = Math.max(now, t + barBreath + tailRit + rollOff + microRubato);
          const breathDyn = 0.96 + 0.06 * Math.sin(Math.PI * phraseProg);
          pluck(noteM, humanT, vel * velNight * breathDyn * rand(0.93, 1.06), br * (M.night > 0.5 ? 0.82 : 1), {
            style: curTheme.style === 'harmonic' ? (orn === 'harm' ? 'harm' : 'guitar') : curTheme.style,
            ornament: orn
          });
        }

        // Trigger authored Dongxiao / Bamboo Flute counter-phrase with natural breath rubato
        if (curTheme.flute) {
          for (let fi = 0; fi < curTheme.flute.length; fi++) {
            const [fStep, fMidi, fDur, fLv] = curTheme.flute[fi];
            if (Math.floor(fStep) === themeStep) {
              const fracOff = (fStep - themeStep) * spb + rand(0.006, 0.014);
              flute(fMidi + (M.night > 0.65 ? -12 : 0), Math.max(now, t + fracOff), fDur * spb, fLv * (M.night > 0.5 ? 0.72 : 0.92));
            }
          }
        }

        // Subtle live-player tempo breathing across the bar & gentle ritardando into the rest
        const stepRubato = (themeStep >= totalSteps - 3 ? spb * 0.055 : 0) + Math.sin(themeStep * 0.785) * 0.004;
        themeStep++;
        next += Math.max(0.08, spb + stepRubato);
        beat++;

        // End of 3-5 bar phrase -> enter 6-12s pure nature ASMR breathing rest!
        if (themeStep >= totalSteps) {
          calmPhase = 'rest';
          const silenceSec = M.night > 0.5 ? rand(7.8, 13.5) : rand(6.2, 11.8);
          restUntil = next + silenceSec;
          // Gently sigh the cello pad down during the nature rest so water & birds shine
          padBus.gain.setTargetAtTime(M.night > 0.5 ? 0.022 : 0.032, next, 2.4);
        }
      } else if (M.mood === 'bite') {
        // Pure, quiet "black-float" breath-hold hush (no repetitive low D2 heartbeat pulse)
        const spb = 0.52;
        next += spb;
        beat++;
      } else if (M.mood === 'fight') {
        // Progressive big-game battle score: restrained fingerpicked syncopation + warm Cello bed
        const e = clamp(M.excite, 0, 1);
        const tens = clamp(M.tension, 0, 1);
        const drive = clamp(e * 0.62 + tens * 0.38, 0, 1);
        const bpm = 106 + drive * 32;
        const spb = 60 / bpm / 2;
        const step = beat % 8;

        // 4-chord dramatic modal progression cycling every 2 bars: Dm -> Bbmaj7 -> Gm7 -> Asus4
        if (step === 0 && bar % 2 === 0) {
          const progIdx = Math.floor(bar / 2) % 4;
          const fightChords = [
            [38, 45, 50, 53], // Dm
            [34, 41, 46, 50], // Bbadd9
            [43, 50, 55, 58], // Gm7
            [45, 52, 57, 62]  // Asus4
          ];
          setPad(fightChords[progIdx], 0.050 + drive * 0.024, t, { brightCello: drive > 0.64 });
        }

        const progIdx = Math.floor(bar / 2) % 4;
        const bassRoots = [38, 34, 43, 45];
        const rootNow = bassRoots[progIdx];
        const ostPattern = [0, 2, 3, 4, 2, 3, 5, 4];
        const deg = ostPattern[step] + (drive > 0.55 ? 2 : 0);
        const noteM = scaleNote(MIN, deg, 0);

        // Layer 1: ultra-light fingerpicked ghost accents, no synthetic low drum
        if (step === 0 && drive > 0.14) drum(t + spb * 0.16, 0.10 + drive * 0.08, true, rootNow + 12);
        if (step === 3 && drive > 0.22) drum(t, 0.11 + drive * 0.09, true, noteM);
        if (step === 6 && drive > 0.34) drum(t, 0.10 + drive * 0.09, false, noteM + (drive > 0.62 ? 12 : 7));

        // Layer 2: Syncopated Pipa / Acoustic Guitar ostinato & rapid tremolo rolls ("切分轮指驱动")
        const fightRubato = Math.max(now, t + (step % 2 === 1 ? rand(0.004, 0.009) : rand(-0.004, 0.006)));
        if (step === 0) {
          pluck(rootNow, Math.max(now, t + rand(-0.003, 0.005)), 0.26 + drive * 0.16, 0.34 + drive * 0.18, { style: 'guitar' });
        }
        if ((step === 0 || step === 3 || step === 6) && drive > 0.34) {
          // Signature syncopated Pipa/Guitar tremolo roll on 3+3+2 accents!
          if (step === 3 || (step === 6 && bar % 2 === 1)) {
            tremoloRoll(noteM + (drive > 0.65 ? 12 : 0), fightRubato, spb, 0.20 + drive * 0.20, 0.62 + drive * 0.30);
          } else {
            pluck(noteM, fightRubato, 0.24 + drive * 0.22, 0.55 + drive * 0.32, { style: 'pipa' });
          }
        } else if (drive > 0.26 || step % 2 === 0) {
          pluck(noteM, fightRubato, 0.14 + drive * 0.18, 0.44 + drive * 0.30, { style: drive > 0.48 ? 'pipa' : 'guitar' });
        }

        // Layer 3: High-tension octave harmonic answer at peak adrenaline
        if (step === 6 && bar % 2 === 0 && drive > 0.58) {
          pluck(scaleNote(MIN, deg + 5, 0), Math.max(now, fightRubato + rand(0.008, 0.014)), 0.22 + drive * 0.16, 0.82, { style: 'guzheng', ornament: 'slide' });
        }

        next += spb;
        beat++;
        if (step === 7) bar++;
      } else if (M.mood === 'lost') {
        if (lostT < 5) {
          pluck(scaleNote(MIN, 4 - lostT, 0), t, 0.22 - lostT * 0.032, 0.36, { style: 'guitar' });
        }
        lostT++;
        next += 0.25 + lostT * 0.055;
        if (lostT > 11) M.target = 'calm';
      } else if (M.mood === 'win') {
        // Warm, glorious acoustic arpeggio & natural harmonics bloom (zero metallic gong!)
        if (winT < WIN_ARP.length) {
          const [wm, wv, wb, wst] = WIN_ARP[winT];
          pluck(wm, t, wv, wb, {
            style: wst,
            ornament: wst === 'harm' ? 'harm' : (winT === 6 ? 'slide' : null)
          });
        }
        winT++;
        next += winT <= WIN_ARP.length ? (0.082 + winT * 0.008) : 0.12;
        if (winT > 34) M.target = 'calm';
      }
    }
  }

  M.update = (dt, game) => {
    curtainActive = !!(game && game.warmingCurtain);
    const m = game.mode, f = m && m.fight;
    const tk = m && m.tackle, rk = tk && tk.reel ? tk.reel.kind : 'spin';
    const id = game.modeId || 'tai';
    curModeId = id;
    if (game.spotDef && game.spotDef.id) spotId = game.spotDef.id;
    else if (game.spot && game.spot.id) spotId = game.spot.id;

    setRig(
      id === 'tai' ? 'none' : id === 'fly' ? 'fly' : rk,
      tk && tk.reel ? tk.reel.size || 1 : 1,
      id === 'tai' || id === 'ice' ? 'mono' : id === 'fly' ? 'fly' : 'braid'
    );
    const fighting = !!(f && m && (m.state === 'fight' || m.state === 'hand' || m.state === 'landing') && game.state === 'play');
    setFightState(fighting ? {
      paid: f.paid || 0,
      tension: f.tension || 0,
      lineKg: f.lineKg || 1,
      near: f.close || 0,
      t: f.t || 0,
      behaviour: f.behaviour,
      kg: f.c ? f.c.weightKg : f.kg || 0
    } : null);

    if (!init()) return;
    M.night = game.sky ? finClamp(game.sky.current.night, 0, 1, 0) : 0;

    let target = 'calm';
    if (game.state === 'reveal') target = M.mood === 'win' || M.target === 'win' ? 'win' : 'calm';
    else if ((fighting && m.state !== 'landing') || (m && m.state === 'hand' && f)) {
      target = 'fight';
      M.tension = clamp(f.tension / Math.max(0.1, f.lineKg) * 1.3, 0, 1);
    } else if (fighting) {
      target = 'fight';
    } else if (m && (
      m.state === 'bite' ||
      (m.signal && ['dun', 'hei', 'song', 'zou'].includes(m.signal.type)) ||
      (m.rise && m.rise.phase === 'up') ||
      (m.followers && m.followers.some && m.followers.some((fo) => fo && fo.interest > 0.65))
    )) {
      target = 'bite';
    }

    if (M.target !== 'win' && !(M.target === 'lost' && target === 'calm')) M.target = target;
    if (M.mood === 'fight' || M.target === 'fight') fightFrames++;
    else fightFrames = 0;

    const mix = fightMix();
    M.excite = finClamp(mix.excite, 0, 1, 0);

    // Sidechain ducking:
    // 1) In `bite` (black-float / visual-follow suspense): drop BGM immediately by -9 dB (0.355x)!
    // 2) In `fight` when drag screams (`mix.pay`) OR taut line slices/whistles (`mix.slice`, `mix.aeolian`):
    //    carve -5.2 dB out of 880 Hz+ mid-highs via `duckFilter` AND gently step back overall gain!
    const now = A.currentTime;
    const scDrive = clamp(Math.max((mix.pay || 0) / 2.8, (mix.slice || 0) * 1.15, (mix.aeolian || 0) * 1.38), 0, 1);
    const targetShelfDb = M.mood === 'fight' ? (-5.2 * scDrive) : (M.mood === 'bite' ? -3.5 : 0);
    const curShelf = duckFilter ? duckFilter.gain.value : 0;
    if (duckFilter) {
      duckFilter.gain.setTargetAtTime(fin(targetShelfDb, 0), now, targetShelfDb < curShelf ? 0.055 : 0.34);
    }

    const biteAtten = (M.mood === 'bite' || M.target === 'bite') ? 0.355 : 1.0; // -9.0 dB breath-hold!
    const fightDuck = 1 - 0.24 * scDrive;
    const aqScale = game.view === 'aquarium' ? 0.62 : 1.0;
    const wantGain = M.on ? finClamp(M.vol * biteAtten * fightDuck * aqScale, 0, 1.2, 0.4) : 0;
    const tcBus = (biteAtten < 1 || scDrive > 0.2) ? 0.16 : 0.75;
    bus.gain.setTargetAtTime(wantGain, now, tcBus);
  };

  events.on('spot-loaded', (ev) => {
    if (ev && ev.spot && ev.spot.id) spotId = ev.spot.id;
    if (ev && ev.mode) curModeId = ev.mode;
    if (M.mood === 'calm') {
      calmPhase = 'rest';
      restUntil = A ? A.currentTime + 0.8 : 0;
    }
  });
  events.on('result', (why) => {
    if (LOST.has(why) && (M.mood === 'fight' || M.target === 'fight')) M.target = 'lost';
  });
  M.win = () => { M.target = 'win'; };
  M.setOn = (on) => { M.on = !!on; };
  M.isActive = () => !!(A && A.state === 'running' && M.on);
  M.warmStatus = () => ({
    active: !!(A && A.state === 'running'),
    warmed: plucks.size,
    total: WARM_NOTES.length,
    pipaReady: plucks.has('62|pipa')
  });
  return M;
}
