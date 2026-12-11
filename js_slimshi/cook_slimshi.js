/* The kitchen. Once a fish is landed, it goes to one of four kitchens and is cooked in
   front of the lens: a steamer, a street fryer, an earthenware braise, and a clean open
   pass. Drawn as its own scene over the blurred live world, like the catch reveal.

   Everything is built at real size: a 40 cm fish is 0.40 m on a 0.9 m board, and the
   camera frames it the way a food film would. */

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, damp, rand, pbr, bus } from './core_slimshi.js';
import { buildFish } from './fish_slimshi.js';
import { SPECIES } from './content_slimshi.js';
import { sfx } from './audio_slimshi.js';
import { createChefArms, gripPose, handOnHandle, handFlatOn, handPinchAt, handSamples, POSES as HP, preloadChefHands } from './cookhands_slimshi.js';
import { buildRoom, preloadCookAssets, cookAssetsReady, probeFor, ROOM_LOOK, treeStats, attachScanInBox } from './cookset_slimshi.js';
import { DISH, dishesFor, defaultDish, familyOf, SEAFOOD_IDS, dishBuffOf, dishName, dishAffinityOf, freshnessOf } from './dishes_slimshi.js';
import {
  PACK_K_MAPS, applyCustomMap, applyOptionalCustomStem, customNormalTex, customTexRecord,
  flushCustomTexDecodeWork, flushDeferredCustomTexMutations, flushCustomTexGPU
} from './customtex_slimshi.js';
import { profile } from './profile_slimshi.js';
import { SEAFOOD_LOOKS } from './seafood_slimshi.js';
import { RECIPES } from './recipes_slimshi.js';
import './recipes2_slimshi.js';
import './recipes3_slimshi.js';
import { laminarGasFlame, cookFishTuning, wholeFishPose } from './recipekit_slimshi.js';
import { measure as clipMeasure } from './cookclip_slimshi.js';
import { syncClip, chilliPasteMaps } from './cookfood_slimshi.js';
import { createCuteFishBar, showCuteSceneLoader, dismissAllSceneLoaders } from './fishloader_slimshi.js';

export const COOKS = [
  {
    key: 'siji', zh: '凤凰四季', en: 'Fenghuang Siji', stars: 4,
    noteZh: '粤菜的讲究：清蒸、白灼、上汤，鲜字当头，火候只在分秒之间。',
    noteEn: 'Cantonese care: steamed, poached, clear broths. Freshness first, the timing down to the second.'
  },
  {
    key: 'jiahua', zh: '嘉华小吃', en: 'Jiahua Snacks', stars: 4,
    noteZh: '巷口的油锅、炭炉和铁板，现炸现烤，烫手的时候就该咬下去。',
    noteEn: 'The alley fryer, the charcoal trough and the griddle. Eat it while it still spits.'
  },
  {
    key: 'niuti', zh: '老兵牛蹄', en: 'Laobing Niuti', stars: 4,
    noteZh: '砂锅老卤、酸菜红油、奶白鱼汤，小火慢收，汤汁能挂住勺背。',
    noteEn: 'Old braising liquor, pickled-mustard broth, milky fish soup. Slow, until it coats the ladle.'
  },
  {
    key: 'taomilao', zh: '淘米捞', en: 'Taomilao', stars: 5,
    noteZh: '明档现做：刺身一刀到底，鱼皮煎到金黄，黄油香草一勺一勺浇。',
    noteEn: 'The open pass: sashimi in one stroke, skin crisped gold, basted spoon by spoon with butter and herbs.'
  }
];

/* ------------------------------------------------------------------ small helpers */

const easeIO = (u) => u * u * (3 - 2 * u);
function seg(t, a, b, kind = 'io') {
  if (b === a) return t >= b ? 1 : 0;
  const u = clamp((t - a) / (b - a));
  if (kind === 'in') return u * u;
  if (kind === 'out') return 1 - (1 - u) * (1 - u);
  if (kind === 'lin') return u;
  if (kind === 'back') { const s = 1.9; return u <= 0 ? 0 : u >= 1 ? 1 : 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2); }
  return easeIO(u);
}
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const starRow = (n) => '★★★★★'.slice(0, Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - Math.max(0, Math.min(5, n))));
const pct = (v) => `${Math.round((Number(v) || 0) * 100)}%`;
function speciesLabel(c, lang = 'zh') {
  const sp = (c && SPECIES[c.id]) || null;
  if (lang === 'en') return (sp && (sp.en || sp.nameEn || sp.labelEn)) || (c && c.id) || 'fish';
  return (sp && (sp.zh || sp.nameZh || sp.labelZh)) || (c && c.id) || '鲜鱼';
}
function cookFastPath(engine, q = null) {
  const quality = q || (engine && engine.quality) || {};
  const cores = Number(typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 0;
  const mem = Number(typeof navigator !== 'undefined' && navigator.deviceMemory) || 0;
  const dpr = Number(typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const px = Math.max(1, (engine && engine.width) || (typeof window !== 'undefined' ? window.innerWidth : 1280)) *
    Math.max(1, (engine && engine.height) || (typeof window !== 'undefined' ? window.innerHeight : 720)) *
    Math.min(2, dpr);
  return !!(quality.fastPath || quality.low || (quality.ao || 0) <= 0.34 || (quality.msaa || 0) <= 0 || (cores && cores <= 4) || (mem && mem <= 6) || (px > 2400000 && cores && cores <= 8));
}
function cookQuality(q, fastPath) {
  const base = q ? { ...q } : { ao: 0.5, msaa: 0 };
  if (!fastPath) return base;
  return { ...base, ao: 0, msaa: 0, fastPath: true };
}
function buildCraftTimeline(st, dish) {
  const d = Math.max(10, st && st.duration ? st.duration : 16);
  const fireBand = dish && /蒸|白灼|刺身/.test(dish.id)
    ? [0.54, 0.72]
    : dish && /汤|yutang|soup/.test(dish.recipe || '')
      ? [0.46, 0.60]
      : dish && /hongshao|suancai|kaoyu|zha|tieban|baochao|xiangjian|youmen|jiaoyanxia/.test(dish.id)
        ? [0.58, 0.74]
        : [0.50, 0.68];
  return [
    {
      key: 'knife',
      titleZh: '第一式 · 运刀改花',
      promptZh: (dish && dish.knifeWorkZh) || '看准翠玉甜区，轻点落刀，纹理会自己开花。',
      start: Math.max(0.9, d * 0.10),
      end: Math.min(d * 0.32, d - 6.2)
    },
    {
      key: 'fire',
      titleZh: '第二式 · 文武控火',
      promptZh: (dish && dish.heatRuleZh) || '按住升温，松手稳火，把锅气卡进最甜的火候带。',
      start: Math.max(2.6, d * 0.32),
      end: Math.min(d * 0.78, d - 2.8),
      zone: fireBand
    },
    {
      key: 'finish',
      titleZh: '第三式 · 滚油封香',
      promptZh: (dish && dish.finishCueZh) || '出锅瞬间轻按一下，让滚油沿着葱丝激出满堂鲜香。',
      start: Math.max(5.4, d * 0.78),
      end: Math.max(d - 0.12, d * 0.94)
    }
  ];
}
function craftTierTitle(score) {
  if (score >= 98) return '神厨·极品五星（天下一鲜）';
  if (score >= 95) return '★★★★★ 极品神肴';
  if (score >= 90) return '★★★★ 满堂鲜香';
  return '★★★★ 主厨稳出';
}
function craftMetricNote(score, good, mid) {
  if (score >= 95) return good;
  if (score >= 86) return mid;
  return '尚有余韵';
}

/* ------------------------------------------------------------------ painted maps */

const TEX = new Map();
function makeCanvas(w, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function texFrom(canvas, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
/* A normal map from a grayscale height canvas, by central differences. Every painted
   surface here gets one; without it wood, clay and cloth read as stickers. */
function normalsFrom(canvas, strength = 2) {
  const w = canvas.width, h = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, g] = makeCanvas(w, h);
  const out = g.createImageData(w, h);
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx, ny = -dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      out.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((nz / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
function noiseFill(g, w, h, n, alpha, light = 0.5, r = 1.4) {
  for (let i = 0; i < n; i++) {
    const v = Math.random() > light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, r * (0.4 + Math.random()), 0, 6.284); g.fill();
  }
}
function paint(name, w, h, draw) {
  const cw = Math.min(w, 256), ch = Math.min(h, 256);
  const key = `${name}-${cw}`;
  if (TEX.has(key)) return TEX.get(key);
  const albedo = makeCanvas(cw, ch);
  const height = makeCanvas(cw, ch);
  const rough = makeCanvas(cw, ch);
  draw(albedo[1], height[1], rough[1], cw, ch);
  const hN = normalsFrom(height[0], 3.2);
  const out = {
    map: texFrom(albedo[0]),
    normalMap: hN,
    roughnessMap: texFrom(rough[0], { srgb: false })
  };
  TEX.set(key, out);
  return out;
}

const T = {
  steel: () => paint('steel', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const y = Math.random() * h;
      g.strokeStyle = `rgba(${255 - Math.random() * 90 | 0},255,255,${0.02 + Math.random() * 0.05})`;
      g.lineWidth = Math.random() * 1.4;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (Math.random() - 0.5) * 2); g.stroke();
    }
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const y = Math.random() * h;
      gh.strokeStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},0,0,${0.05 + Math.random() * 0.1})`;
      gh.lineWidth = Math.random() * 1.2;
      gh.beginPath(); gh.moveTo(0, y); gh.lineTo(w, y); gh.stroke();
    }
    gr.fillStyle = '#5a5a5a'; gr.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const y = Math.random() * h;
      gr.strokeStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},0,0,${0.05 + Math.random() * 0.08})`;
      gr.lineWidth = Math.random() * 2.4;
      gr.beginPath(); gr.moveTo(0, y); gr.lineTo(w, y); gr.stroke();
    }
  }),
  /* honed black granite: a dense, even crystal speckle with soft cloud in the stone, and a
     height map that is only fine grain, so the slab reads flat and polished, not pitted */
  stone: () => paint('stone', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#2a2a2b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 40 + Math.random() * 120;
      const gd = g.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() > 0.5 ? '70,68,66' : '18,18,20';
      gd.addColorStop(0, `rgba(${v},0.18)`); gd.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = gd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 5500; i++) {
      const x = Math.random() * w, y = Math.random() * h, s = 0.5 + Math.random() * 1.4;
      const k = Math.random();
      g.fillStyle = k > 0.93 ? `rgba(225,222,215,${0.35 + Math.random() * 0.4})` : k > 0.7 ? `rgba(110,104,98,${0.3 + Math.random() * 0.3})` : `rgba(8,8,10,${0.3 + Math.random() * 0.4})`;
      g.fillRect(x, y, s, s);
    }
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 2250; i++) {
      gh.fillStyle = `rgba(${Math.random() > 0.5 ? 150 : 110},${Math.random() > 0.5 ? 150 : 110},128,0.5)`;
      gh.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
    gr.fillStyle = '#5a5a5a'; gr.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 90;
      const gd = gr.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() > 0.5 ? 120 : 30;
      gd.addColorStop(0, `rgba(${v},${v},${v},0.25)`); gd.addColorStop(1, `rgba(${v},${v},${v},0)`);
      gr.fillStyle = gd; gr.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }),
  marble: () => paint('marble', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#e7e2d8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 16; k++) {
      g.strokeStyle = `rgba(${120 + Math.random() * 40 | 0},${118 + Math.random() * 34 | 0},${112 + Math.random() * 30 | 0},${0.06 + Math.random() * 0.14})`;
      g.lineWidth = 0.6 + Math.random() * 3.4;
      g.beginPath();
      let x = -20, y = Math.random() * h;
      g.moveTo(x, y);
      while (x < w + 20) { x += 14 + Math.random() * 30; y += (Math.random() - 0.48) * 26; g.lineTo(x, y); }
      g.stroke();
    }
    noiseFill(g, w, h, 3000, 0.028, 0.5, 1.1);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let k = 0; k < 16; k++) {
      gh.strokeStyle = 'rgba(0,0,0,0.22)'; gh.lineWidth = 0.6 + Math.random() * 2;
      gh.beginPath(); let x = -20, y = Math.random() * h; gh.moveTo(x, y);
      while (x < w + 20) { x += 14 + Math.random() * 30; y += (Math.random() - 0.48) * 26; gh.lineTo(x, y); }
      gh.stroke();
    }
    gr.fillStyle = '#3a3a3a'; gr.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      gr.fillStyle = `rgba(${Math.random() > 0.5 ? 220 : 30},0,0,0.1)`;
      gr.beginPath(); gr.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 30, 0, 6.284); gr.fill();
    }
  }),
  slate: () => paint('slate', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#25282b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 110;
      const gd = g.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() > 0.5 ? '72,78,84' : '14,15,17';
      gd.addColorStop(0, `rgba(${v},0.22)`); gd.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = gd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // faint lamination, broken, never a full line
    for (let i = 0; i < 160; i++) {
      const y = Math.random() * h, x = Math.random() * w, l = 40 + Math.random() * 200;
      g.fillStyle = `rgba(110,118,124,${0.02 + Math.random() * 0.04})`; g.fillRect(x, y, l, 0.6 + Math.random());
    }
    noiseFill(g, w, h, 6000, 0.05, 0.45, 0.7);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 80;
      const gd = gh.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() > 0.5 ? 170 : 90;
      gd.addColorStop(0, `rgba(${v},${v},${v},0.3)`); gd.addColorStop(1, `rgba(${v},${v},${v},0)`);
      gh.fillStyle = gd; gh.fillRect(x - r, y - r, r * 2, r * 2);
    }
    gr.fillStyle = '#9a9a9a'; gr.fillRect(0, 0, w, h);
    noiseFill(gr, w, h, 800, 0.08, 0.5, 2);
  }),
  clay: () => paint('clay', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#8a4a32'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = Math.random();
      g.fillStyle = v > 0.5 ? `rgba(200,160,120,${0.02 + Math.random() * 0.07})` : `rgba(40,18,10,${0.02 + Math.random() * 0.08})`;
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 9, 0, 6.284); g.fill();
    }
    noiseFill(g, w, h, 6000, 0.05, 0.5, 0.9);
    // throwing rings
    for (let y = 0; y < h; y += 3) {
      gh.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},0,0,${0.02 + Math.random() * 0.04})`;
      gh.fillRect(0, y, w, 1);
    }
    gh.fillStyle = 'rgba(128,128,128,0.35)'; gh.fillRect(0, 0, w, h);
    gr.fillStyle = '#a0a0a0'; gr.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      gr.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 40},0,0,0.1)`;
      gr.beginPath(); gr.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 14, 0, 6.284); gr.fill();
    }
  }),
  paper: () => paint('paper', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#e6d9bd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      g.strokeStyle = `rgba(${Math.random() > 0.5 ? 255 : 120},${Math.random() > 0.5 ? 240 : 110},200,${0.03 + Math.random() * 0.05})`;
      g.lineWidth = 0.5 + Math.random();
      const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke();
    }
    noiseFill(g, w, h, 2400, 0.03, 0.5, 1.0);
    // grease: a few translucent dark blooms
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(90,60,20,0.05)';
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 0, 6.284); g.fill();
    }
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) {
      gh.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},0,0,0.05)`;
      gh.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    gr.fillStyle = '#8c8c8c'; gr.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) {
      gr.fillStyle = `rgba(${Math.random() > 0.5 ? 240 : 60},0,0,0.07)`;
      gr.beginPath(); gr.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 40, 0, 6.284); gr.fill();
    }
  }),
  bamboo: () => paint('bamboo', 256, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#d6c495'; g.fillRect(0, 0, w, h);
    // laminated strips: each a slightly different straw, with a darker seam between
    for (let x = 0; x < w; x += 16) {
      const v = Math.random();
      g.fillStyle = `rgba(${200 + v * 30 | 0},${180 + v * 30 | 0},${120 + v * 30 | 0},0.55)`; g.fillRect(x, 0, 15, h);
      g.fillStyle = 'rgba(90,70,36,0.35)'; g.fillRect(x + 15, 0, 1, h);
      gh.fillStyle = '#808080'; gh.fillRect(x, 0, 15, h); gh.fillStyle = '#404040'; gh.fillRect(x + 15, 0, 1, h);
    }
    for (let i = 0; i < 420; i++) {
      g.strokeStyle = `rgba(${130 + Math.random() * 50 | 0},${105 + Math.random() * 40 | 0},55,${0.04 + Math.random() * 0.08})`;
      g.lineWidth = 0.5 + Math.random();
      const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 3, h); g.stroke();
    }
    // rattan lashing stitches across the band
    for (let y = 0; y < h; y += 64) for (let x = 6; x < w; x += 32) {
      g.fillStyle = 'rgba(120,86,40,0.55)'; g.fillRect(x, y + 20, 5, 22);
      gh.fillStyle = '#b0b0b0'; gh.fillRect(x, y + 20, 5, 22);
    }
    noiseFill(g, w, h, 1600, 0.04, 0.55, 0.8);
    gr.fillStyle = '#b4b4b4'; gr.fillRect(0, 0, w, h);
    noiseFill(gr, w, h, 700, 0.1, 0.5, 1.4);
  }),
  weave: () => paint('weave', 256, 256, (g, gh, gr, w, h) => {
    // a twill of bamboo splints, over two under two
    g.fillStyle = '#c9b582'; g.fillRect(0, 0, w, h);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    const n = 16, c = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const over = ((i + j) >> 1) % 2 === 0;
      const v = Math.random() * 18;
      g.fillStyle = over ? `rgb(${214 + v | 0},${196 + v | 0},${142 + v | 0})` : `rgb(${176 + v | 0},${154 + v | 0},${102 + v | 0})`;
      g.fillRect(i * c + 0.5, j * c + 0.5, c - 1, c - 1);
      const gd = over ? gh.createLinearGradient(i * c, 0, i * c + c, 0) : gh.createLinearGradient(0, j * c, 0, j * c + c);
      gd.addColorStop(0, '#606060'); gd.addColorStop(0.5, over ? '#c8c8c8' : '#9a9a9a'); gd.addColorStop(1, '#606060');
      gh.fillStyle = gd; gh.fillRect(i * c, j * c, c, c);
    }
    noiseFill(g, w, h, 900, 0.05, 0.5, 0.8);
    gr.fillStyle = '#bcbcbc'; gr.fillRect(0, 0, w, h);
  }),
  cloth: () => paint('cloth', 256, 256, (g, gh, gr, w, h) => {
    g.fillStyle = '#d8d2c4'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) {
      g.fillStyle = `rgba(0,0,0,${x % 6 ? 0.035 : 0.06})`; g.fillRect(x, 0, 1.4, h);
      gh.fillStyle = `rgba(${x % 6 ? 255 : 0},0,0,0.16)`; gh.fillRect(x, 0, 1.4, h);
    }
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = `rgba(255,255,255,${y % 6 ? 0.05 : 0.09})`; g.fillRect(0, y, w, 1.4);
      gh.fillStyle = `rgba(${y % 6 ? 0 : 255},0,0,0.14)`; gh.fillRect(0, y, w, 1.4);
    }
    noiseFill(g, w, h, 900, 0.03, 0.5, 1.0);
    gr.fillStyle = '#b0b0b0'; gr.fillRect(0, 0, w, h);
    noiseFill(gr, w, h, 400, 0.1, 0.5, 2);
  }),
  flesh: () => paint('flesh', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#e8b6a8'; g.fillRect(0, 0, w, h);
    // muscle flakes along the body: fine arcs
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h;
      g.strokeStyle = `rgba(210,140,130,${0.10 + Math.random() * 0.16})`;
      g.lineWidth = 1 + Math.random() * 2.4;
      g.beginPath();
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(255,236,226,${0.10 + Math.random() * 0.14})`;
      g.lineWidth = 0.8 + Math.random() * 1.6;
      const y = Math.random() * h;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 20, w * 0.7, y - 20, w, y); g.stroke();
    }
    noiseFill(g, w, h, 1400, 0.03, 0.6, 1.2);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h;
      gh.strokeStyle = 'rgba(0,0,0,0.22)'; gh.lineWidth = 1 + Math.random() * 2;
      gh.beginPath(); for (let x = 0; x <= w; x += 16) gh.lineTo(x, y + Math.sin(x * 0.03 + i) * 3); gh.stroke();
    }
    gr.fillStyle = '#4a4a4a'; gr.fillRect(0, 0, w, h);
    noiseFill(gr, w, h, 600, 0.09, 0.5, 2);
  }),
  tile: () => paint('tile', 512, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#eef0ec'; g.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 244 + Math.random() * 8;
      g.fillStyle = `rgb(${v},${v + 1},${v - 2})`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(i * s + 5, j * s + 5, s - 10, 6);
    }
    g.strokeStyle = 'rgba(150,158,150,0.85)'; g.lineWidth = 2.4;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
    noiseFill(g, w, h, 800, 0.02, 0.5, 1);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    gh.strokeStyle = 'rgba(0,0,0,0.55)'; gh.lineWidth = 3;
    for (let i = 0; i <= n; i++) { gh.beginPath(); gh.moveTo(i * s, 0); gh.lineTo(i * s, h); gh.stroke(); gh.beginPath(); gh.moveTo(0, i * s); gh.lineTo(w, i * s); gh.stroke(); }
    gr.fillStyle = '#262626'; gr.fillRect(0, 0, w, h);
  }),
  woodgrain: () => paint('woodgrain', 256, 512, (g, gh, gr, w, h) => {
    g.fillStyle = '#8a6238'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * w;
      g.strokeStyle = `rgba(${40 + Math.random() * 60 | 0},${26 + Math.random() * 40 | 0},12,${0.05 + Math.random() * 0.16})`;
      g.lineWidth = 0.5 + Math.random() * 2.6;
      g.beginPath();
      for (let y = 0; y <= h; y += 12) g.lineTo(x + Math.sin(y * 0.02 + i) * 4 + Math.sin(y * 0.006) * 8, y);
      g.stroke();
    }
    noiseFill(g, w, h, 2000, 0.04, 0.5, 1.0);
    gh.fillStyle = '#808080'; gh.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      const x = Math.random() * w;
      gh.strokeStyle = 'rgba(0,0,0,0.18)'; gh.lineWidth = 0.6 + Math.random() * 1.6;
      gh.beginPath(); for (let y = 0; y <= h; y += 12) gh.lineTo(x + Math.sin(y * 0.02 + i) * 4, y); gh.stroke();
    }
    gr.fillStyle = '#6a6a6a'; gr.fillRect(0, 0, w, h);
    noiseFill(gr, w, h, 500, 0.06, 0.5, 1.2);
  })
};

/* ------------------------------------------------------------------ materials */

const MATS = {};
function mat(name) {
  if (MATS[name]) return MATS[name];
  let m;
  switch (name) {
    case 'steel': {
      const t = T.steel();
      m = new THREE.MeshPhysicalMaterial({
        color: 0xd7dade, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
        roughness: 0.42, metalness: 1.0, normalScale: new THREE.Vector2(0.5, 0.5),
        clearcoat: 0.25, clearcoatRoughness: 0.22
      });
      break;
    }
    case 'steelDark': {
      const t = T.steel();
      m = new THREE.MeshPhysicalMaterial({ color: 0x8d9298, map: t.map, roughnessMap: t.roughnessMap, roughness: 0.5, metalness: 1, normalScale: new THREE.Vector2(0.6, 0.6) });
      break;
    }
    case 'stone': {
      const t = T.stone();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: t.roughnessMap, roughness: 0.45, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.18 });
      break;
    }
    case 'marble': {
      const t = T.marble();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.28, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.18 });
      break;
    }
    case 'slateMat': {
      const t = T.slate();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.72, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.52 });
      applyCustomMap(m, 'map', 'slate_platter_slimshi.jpg', { repeat: [1.4, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xdadfe4); } });
      applyCustomMap(m, 'bumpMap', 'slate_platter_slimshi.jpg', { repeat: [1.4, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0016; } });
      break;
    }
    case 'clay': {
      const t = T.clay();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.78, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.55 });
      break;
    }
    case 'paper': {
      const t = T.paper();
      m = new THREE.MeshPhysicalMaterial({ color: 0xcbb286, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.86, metalness: 0, side: THREE.DoubleSide, clearcoat: 0.06 });
      break;
    }
    case 'bamboo': {
      const t = T.bamboo();
      m = new THREE.MeshPhysicalMaterial({ color: 0xf0e6d0, map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: t.roughnessMap, roughness: 0.76, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.5, sheen: 0.3, sheenColor: new THREE.Color(0xfff0d0) });
      applyCustomMap(m, 'map', 'bamboo_mat_slimshi.jpg', { repeat: [2.0, 1.4], srgb: true, onApply: (mt) => { mt.color.setHex(0xece2be); } });
      applyCustomMap(m, 'bumpMap', 'bamboo_mat_slimshi.jpg', { repeat: [2.0, 1.4], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0012; } });
      break;
    }
    case 'bambooMat': {
      const t = T.bamboo();
      m = new THREE.MeshPhysicalMaterial({ color: 0xa4be84, map: t.map, roughness: 0.72, metalness: 0, clearcoat: 0.14, clearcoatRoughness: 0.45, sheen: 0.25, sheenColor: new THREE.Color(0xeef6d8) });
      applyCustomMap(m, 'map', 'bamboo_mat_slimshi.jpg', { repeat: [1.3, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xf4f6ee); } });
      applyCustomMap(m, 'bumpMap', 'bamboo_mat_slimshi.jpg', { repeat: [1.3, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0014; } });
      break;
    }
    case 'weave': {
      const t = T.weave();
      for (const k of ['map', 'normalMap', 'roughnessMap']) { t[k].repeat.set(6, 2); }
      m = new THREE.MeshPhysicalMaterial({ color: 0xf0e6d0, map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: t.roughnessMap, roughness: 0.78, sheen: 0.3, sheenColor: new THREE.Color(0xfff0d0) });
      applyCustomMap(m, 'map', 'cook_bamboo_steamer_weave_rim_slimshi.jpg', { repeat: [3.2, 1.2], srgb: true, onApply: (mt) => { mt.color.setHex(0xf6efe0); } });
      applyCustomMap(m, 'bumpMap', 'cook_bamboo_steamer_weave_rim_slimshi.jpg', { repeat: [3.2, 1.2], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0014; } });
      break;
    }
    case 'cloth': {
      const t = T.cloth();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.9, metalness: 0, sheen: 0.6, sheenColor: new THREE.Color(0xfff4e6), sheenRoughness: 0.7 });
      break;
    }
    case 'flesh': {
      const t = T.flesh();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffd8cc, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.42, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color(0xffd0c0) });
      break;
    }
    case 'tile': {
      const t = T.tile();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughness: 0.3, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.15, normalScale: new THREE.Vector2(0.8, 0.8) });
      break;
    }
    case 'woodgrain': {
      const t = T.woodgrain();
      m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.7, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.5 });
      break;
    }
    case 'board': {
      const w = pbr('wood', { repeat: 1.2, color: 0xd8c8b0, roughness: 0.58, rough: 'wood_rough_slimshi.jpg' });
      w.clearcoat = 0.58; w.clearcoatRoughness = 0.18; w.metalness = 0;
      applyCustomMap(w, 'map', 'cook_endgrain_butcher_block_wet_slimshi.jpg', { repeat: [1.4, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xf4ece2); } });
      applyCustomMap(w, 'bumpMap', 'cook_endgrain_butcher_block_wet_slimshi.jpg', { repeat: [1.4, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0011; } });
      m = w;
      break;
    }
    case 'worktop': {
      // Japanese Hinoki & Walnut spliced chef countertop
      m = pbr('wood', { repeat: 1, color: 0xffffff, roughness: 0.48, rough: 'wood_rough_slimshi.jpg' });
      m.clearcoat = 0.35; m.clearcoatRoughness = 0.25;
      applyCustomMap(m, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [2.6, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xfaf4ec); } });
      applyCustomMap(m, 'bumpMap', 'kitchen_wood_counter_slimshi.jpg', { repeat: [2.6, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0009; } });
      break;
    }
    case 'boardEdge': {
      m = pbr('wood', { repeat: 0.6, color: 0xa89074, roughness: 0.8 });
      break;
    }
    case 'ceramicWhite': {
      // Jingdezhen lotus & sea-wave blue-and-white porcelain (plate_qinghua_slimshi.jpg)
      m = new THREE.MeshPhysicalMaterial({ color: 0xdedbd4, roughness: 0.22, metalness: 0, clearcoat: 0.92, clearcoatRoughness: 0.05, envMapIntensity: 0.75 });
      applyCustomMap(m, 'map', 'plate_qinghua_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true, onApply: (mt) => { mt.color.setHex(0xf4f3ee); } });
      break;
    }
    case 'porcelain': {
      m = new THREE.MeshPhysicalMaterial({ color: 0xe9e7e1, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 0.85, sheen: 0.15, sheenColor: new THREE.Color(0xdfe8f0) });
      applyCustomMap(m, 'map', 'plate_qinghua_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true, onApply: (mt) => { mt.color.setHex(0xf6f5f0); } });
      break;
    }
    case 'qinghuaPlatter': {
      m = new THREE.MeshPhysicalMaterial({
        color: 0xe6e3dc, roughness: 0.14, metalness: 0, clearcoat: 1.0, clearcoatRoughness: 0.032,
        envMapIntensity: 0.98, sheen: 0.22, sheenColor: new THREE.Color(0xe8eef4)
      });
      applyCustomMap(m, 'map', 'plate_qinghua_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true, onApply: (mt) => { mt.color.setHex(0xf7f6f1); } });
      break;
    }
    case 'ceramicCream': {
      // Song Dynasty Longquan celadon ice-crackle glaze (seamless MirroredRepeatWrapping -> zero lathe seam!)
      m = new THREE.MeshPhysicalMaterial({
        color: 0xcfe0d2, roughness: 0.11, metalness: 0, clearcoat: 1.0, clearcoatRoughness: 0.022,
        envMapIntensity: 1.12, sheen: 0.42, sheenColor: new THREE.Color(0xd8f0e2), sheenRoughness: 0.28,
        iridescence: 0.28, iridescenceIOR: 1.42, iridescenceThicknessRange: [180, 420]
      });
      applyCustomMap(m, 'map', 'ceramic_soup_bowl_glaze_slimshi.jpg', {
        repeat: [2, 1], srgb: true,
        wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping,
        onApply: (mt) => { mt.color.setHex(0xf0f7ef); }
      });
      applyCustomMap(m, 'bumpMap', 'ceramic_soup_bowl_glaze_slimshi.jpg', {
        repeat: [2, 1], srgb: false,
        wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping,
        onApply: (mt) => { mt.bumpScale = 0.00022; }
      });
      break;
    }
    case 'rimGold': {
      m = new THREE.MeshPhysicalMaterial({
        color: 0xe2c16a, metalness: 1.0, roughness: 0.16, clearcoat: 0.82, clearcoatRoughness: 0.06,
        envMapIntensity: 1.15
      });
      break;
    }
    case 'wokPatina': {
      // Zhangqiu thousand-hammered seasoned blue-black iron wok (cast_iron_wok_patina_slimshi.jpg)
      m = new THREE.MeshPhysicalMaterial({ color: 0x262930, roughness: 0.36, metalness: 0.78, clearcoat: 0.48, clearcoatRoughness: 0.22 });
      applyCustomMap(m, 'map', 'cast_iron_wok_patina_slimshi.jpg', { repeat: [2.2, 2.2], srgb: true, onApply: (mt) => { mt.color.setHex(0xdce2ea); } });
      applyCustomMap(m, 'bumpMap', 'cast_iron_wok_patina_slimshi.jpg', { repeat: [2.2, 2.2], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0022; } });
      break;
    }
    case 'rubber': m = new THREE.MeshStandardMaterial({ color: 0x1c1e1f, roughness: 0.82 }); break;
    case 'iron': m = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.62, metalness: 0.85 }); break;
    case 'blackSteel': m = new THREE.MeshPhysicalMaterial({ color: 0x17181a, roughness: 0.34, metalness: 0.9, clearcoat: 0.4, clearcoatRoughness: 0.3 }); break;
    case 'copper': m = new THREE.MeshStandardMaterial({ color: 0xb8734a, roughness: 0.32, metalness: 1.0 }); break;
    case 'brass': m = new THREE.MeshStandardMaterial({ color: 0xb99a5a, roughness: 0.3, metalness: 1.0 }); break;
    case 'blade': {
      m = new THREE.MeshPhysicalMaterial({
        color: 0xdce2e8, roughness: 0.09, metalness: 1.0, clearcoat: 0.62, clearcoatRoughness: 0.05,
        envMapIntensity: 1.08
      });
      applyOptionalCustomStem(m, 'map', 'blade_damascus_forged_steel', {
        repeat: [2.6, 1.0], srgb: true,
        onApply: (mt) => { mt.color.setHex(0xf0f4f8); }
      });
      applyOptionalCustomStem(m, 'bumpMap', 'blade_damascus_forged_steel', {
        repeat: [2.6, 1.0], srgb: false,
        onApply: (mt) => { mt.bumpScale = 0.00048; }
      });
      break;
    }
    case 'bladeSpine': {
      m = new THREE.MeshPhysicalMaterial({
        color: 0xe8eef4, roughness: 0.06, metalness: 1.0, clearcoat: 0.78, clearcoatRoughness: 0.035,
        envMapIntensity: 1.2
      });
      applyOptionalCustomStem(m, 'map', 'blade_damascus_forged_steel', {
        repeat: [3.2, 0.35], srgb: true,
        onApply: (mt) => { mt.color.setHex(0xf6f8fb); }
      });
      break;
    }
    case 'herb': m = new THREE.MeshPhysicalMaterial({ color: 0x2e8f24, roughness: 0.24, clearcoat: 0.86, clearcoatRoughness: 0.12, transmission: 0.14, thickness: 0.001, sheen: 0.45, sheenColor: new THREE.Color(0xcaff94) }); break;
    case 'herbPale': m = new THREE.MeshPhysicalMaterial({ color: 0xdef0c2, roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.14, transmission: 0.22, thickness: 0.0012 }); break;
    case 'ginger': m = new THREE.MeshPhysicalMaterial({ color: 0xf2d682, roughness: 0.26, clearcoat: 0.84, clearcoatRoughness: 0.1, transmission: 0.28, thickness: 0.0015, ior: 1.38, sheen: 0.3, sheenColor: new THREE.Color(0xfff4c8) }); break;
    case 'chilli': m = new THREE.MeshPhysicalMaterial({ color: 0xd61e12, roughness: 0.18, clearcoat: 0.95, clearcoatRoughness: 0.06, transmission: 0.12, thickness: 0.0012 }); break;
    case 'anise': m = new THREE.MeshStandardMaterial({ color: 0x522e14, roughness: 0.62 }); break;
    case 'soy': {
      m = new THREE.MeshPhysicalMaterial({ color: 0x2c1508, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 });
      applyCustomMap(m, 'map', 'cook_clay_casserole_glaze_slimshi.jpg', { repeat: [1.8, 1.8], srgb: true, onApply: (mt) => { mt.color.setHex(0xc8b4a4); } });
      break;
    }
    case 'butter': m = new THREE.MeshPhysicalMaterial({ color: 0xf2d27a, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.2 }); break;
    default: m = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.7 });
  }
  // vessels are lathed single sheets: seen from below their outer skin must not vanish
  if (m.side === THREE.FrontSide) m.side = THREE.DoubleSide;
  m.userData.shared = true;
  MATS[name] = m;
  return m;
}

/* ------------------------------------------------------------------ the pass */

const BLUR = {
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir, uRes; varying vec2 vUv;
    void main(){
      vec2 px = uDir / uRes * 2.0;
      vec4 c = texture2D(tDiffuse, vUv) * 0.1964;
      c += (texture2D(tDiffuse, vUv + px * 1.41) + texture2D(tDiffuse, vUv - px * 1.41)) * 0.2969;
      c += (texture2D(tDiffuse, vUv + px * 3.29) + texture2D(tDiffuse, vUv - px * 3.29)) * 0.0941;
      c += (texture2D(tDiffuse, vUv + px * 5.18) + texture2D(tDiffuse, vUv - px * 5.18)) * 0.0108;
      gl_FragColor = c;
    }`
};
/* Composite: the blurred world behind, the kitchen in front, a shallow focus falloff
   away from the action, a warm grade, a vignette and a little grain. */
const COMP = {
  uniforms: {
    tA: { value: null }, tB: { value: null }, tC: { value: null }, uR0: { value: 0.16 },
    uAmt: { value: 0 }, uBgDim: { value: 0.55 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.7 }, uDof: { value: 1.0 }, uTime: { value: 0 }, uWarm: { value: 0.06 }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tA, tB, tC; uniform float uAmt, uBgDim, uAspect, uDof, uTime, uWarm, uR0;
    uniform vec2 uFocus; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec3 bg = texture2D(tA, vUv).rgb * uBgDim;
      vec3 sharp = texture2D(tB, vUv).rgb;
      vec3 soft = texture2D(tC, vUv).rgb;
      float d = length((vUv - uFocus) * vec2(uAspect, 1.0));
      float k = smoothstep(uR0, uR0 + 0.76, d) * uDof;
      vec3 sc = mix(sharp, soft, k);
      {
        float lm = max(sc.r, max(sc.g, sc.b));
        if (lm > 1.15) sc *= (1.15 + 0.95 * (1.0 - exp(-(lm - 1.15) / 1.05))) / lm;
      }
      vec3 c = mix(bg, sc, uAmt);
      // warm culinary grade (3900K-4200K soft tungsten-daylight balance), gentle shadow lift
      c = mix(c, c * vec3(1.05, 1.005, 0.925) + vec3(0.010, 0.005, 0.001), uWarm);
      vec2 q = vUv - 0.5;
      c *= mix(1.0 - 0.34 * uAmt, 1.0, smoothstep(0.95, 0.22, length(q * vec2(1.0, 1.18))));
      c += (h(vUv * 1024.0 + fract(uTime) * 71.3) - 0.5) * 0.012 * uAmt;
      gl_FragColor = vec4(c, 1.0);
    }`
};

/* Ambient occlusion for the kitchen alone: the crease where a fish meets the board, a pan on
   its ring, a hand round a handle. Only opaque, depth-writing things take part (steam cards,
   drips, glass and the thin liquid sheets would print solid shapes). */
class KitchenAO extends GTAOPass {
  overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      if (o.isPoints || o.isLine || o.isSprite) { o.visible = false; return; }
      const m = o.material;
      if (!m) return;
      const mm = Array.isArray(m) ? m[0] : m;
      // a part cut by clipping planes would draw whole in the normal pre-pass (no clipping there)
      if (!mm || mm.transparent || mm.alphaTest > 0 || mm.depthWrite === false || o.userData.noAO || (mm.clippingPlanes && mm.clippingPlanes.length)) o.visible = false;
    });
  }
}

function shouldHideCookPrepassMesh(o) {
  if (!o || !o.isMesh || !o.visible || !o.material) return false;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  if (!mats.length) return false;
  return mats.every((m) => m && (m.colorWrite === false || (m.transparent && (m.opacity ?? 1) <= 0.01)));
}

function hideCookPrepassMeshes(scene) {
  const hidden = [];
  scene.traverse((o) => {
    if (!shouldHideCookPrepassMesh(o)) return;
    hidden.push(o);
    o.visible = false;
  });
  return hidden;
}

function restoreCookPrepassMeshes(hidden) {
  hidden.forEach((o) => { o.visible = true; });
}

const _clearC = new THREE.Color();
class CookPass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene; this.camera = camera;
    this.amount = 0;
    this.needsSwap = true;
    this.enabled = false;
    const half = { type: THREE.HalfFloatType };
    this.rtA = new THREE.WebGLRenderTarget(2, 2, half);
    this.rtB = new THREE.WebGLRenderTarget(2, 2, half);
    // the kitchen itself is multisampled: thin things (wire, threads of scallion, rims) stay clean
    this.samples = 4;
    this.rtScene = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: this.samples });
    this.rtAO = new THREE.WebGLRenderTarget(2, 2, half);
    this.rtSoft = new THREE.WebGLRenderTarget(2, 2, half);
    // the depth of the kitchen on its own, for soft particles
    this.rtDepth = new THREE.WebGLRenderTarget(2, 2, { depthTexture: new THREE.DepthTexture(2, 2), depthBuffer: true });
    this.depthResolution = new THREE.Vector2(this.rtDepth.width, this.rtDepth.height);
    this.depthMat = new THREE.MeshDepthMaterial();
    this.softObjects = [];
    this.blurMat = new THREE.ShaderMaterial(BLUR);
    this.compMat = new THREE.ShaderMaterial(COMP);
    this.quad = new FullScreenQuad(this.blurMat);
    this.focus = new THREE.Vector2(0.5, 0.5);
    this.dof = 1.0;
    this.aoScale = 0.5;
    this.ao = null;
    this.w = 2; this.h = 2;
  }
  /* q: the engine's quality: msaa samples and how much AO (0 = none) */
  configure(q) {
    const samples = q && q.msaa ? q.msaa : 0;
    if (samples !== this.samples) { this.samples = samples; this.rtScene.dispose(); this.rtScene = new THREE.WebGLRenderTarget(Math.max(2, this.w), Math.max(2, this.h), { type: THREE.HalfFloatType, samples }); }
    const ao = q ? q.ao : 0.5;
    if (!ao) { if (this.ao) { this.ao.dispose(); this.ao = null; } this.aoScale = 0; return; }
    this.aoScale = ao;
    if (!this.ao) {
      this.ao = new KitchenAO(this.scene, this.camera, 2, 2);
      // a kitchen is small: the radius is centimetres, not the half metre the swims use
      this.ao.updateGtaoMaterial({ radius: 0.06, distanceExponent: 1.4, thickness: 0.05, scale: 1.0, samples: ao >= 1 ? 16 : 12, distanceFallOff: 1.0, screenSpaceRadius: false });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.9;
    }
    this.ao.setSize(Math.max(2, Math.floor(this.w * ao)), Math.max(2, Math.floor(this.h * ao)));
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    this.rtA.setSize(hw, hh); this.rtB.setSize(hw, hh);
    this.rtScene.setSize(Math.max(2, w), Math.max(2, h));
    this.rtAO.setSize(Math.max(2, w), Math.max(2, h));
    this.rtSoft.setSize(hw, hh);
    this.rtDepth.setSize(Math.max(2, w), Math.max(2, h));
    this.depthResolution.set(this.rtDepth.width, this.rtDepth.height);
    this.blurMat.uniforms.uRes.value.set(hw, hh);
    this.compMat.uniforms.uAspect.value = w / Math.max(1, h);
    if (this.ao) this.ao.setSize(Math.max(2, Math.floor(w * this.aoScale)), Math.max(2, Math.floor(h * this.aoScale)));
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.blurMat.uniforms;
    let src = readBuffer.texture;
    for (let i = 0; i < 2; i++) {
      this.quad.material = this.blurMat;
      u.tDiffuse.value = src; u.uDir.value.set(1, 0);
      renderer.setRenderTarget(this.rtA); this.quad.render(renderer);
      u.tDiffuse.value = this.rtA.texture; u.uDir.value.set(0, 1);
      renderer.setRenderTarget(this.rtB); this.quad.render(renderer);
      src = this.rtB.texture;
    }
    // the kitchen, straight into its own target so it can be softened at the edges
    const prevClear = renderer.getClearColor(_clearC);
    const prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.rtScene);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    /* The game draws shadows on demand (autoUpdate off, needsUpdate once per frame, used up
       by the world render). Ask for this scene's own shadow map, or it samples a map that was
       never drawn. The kitchen's shadows are filtered with a wide PCF kernel (a soft edge, as
       under a diffuser); the swims keep their own filter. */
    const sAuto = renderer.shadowMap.autoUpdate, sNeed = renderer.shadowMap.needsUpdate, sType = renderer.shadowMap.type;
    renderer.shadowMap.autoUpdate = true;
    if (sType !== THREE.BasicShadowMap) renderer.shadowMap.type = THREE.PCFShadowMap;
    /* the depth prepass: everything but the soft things themselves, so each steam card can
       read how far the surface behind it is and fade before it cuts into it */
    const clipPrev = renderer.localClippingEnabled;
    renderer.localClippingEnabled = true;
    if (this.softObjects.length) {
      const vis = this.softObjects.map((o) => o.visible);
      this.softObjects.forEach((o) => { o.visible = false; });
      const hidden = hideCookPrepassMeshes(this.scene);
      const prevOverride = this.scene.overrideMaterial;
      this.scene.overrideMaterial = this.depthMat;
      renderer.setRenderTarget(this.rtDepth);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      this.scene.overrideMaterial = prevOverride;
      restoreCookPrepassMeshes(hidden);
      this.softObjects.forEach((o, i) => { o.visible = vis[i]; });
      renderer.setRenderTarget(this.rtScene);
    }
    renderer.render(this.scene, this.camera);
    renderer.localClippingEnabled = clipPrev;
    renderer.shadowMap.autoUpdate = sAuto; renderer.shadowMap.needsUpdate = sNeed; renderer.shadowMap.type = sType;
    let sharp = this.rtScene;
    if (this.ao && this.aoScale > 0) {
      renderer.localClippingEnabled = true;
      const hidden = hideCookPrepassMeshes(this.scene);
      this.ao.render(renderer, this.rtAO, this.rtScene);
      restoreCookPrepassMeshes(hidden);
      renderer.localClippingEnabled = clipPrev;
      sharp = this.rtAO;
    }
    // soften it at half resolution
    this.quad.material = this.blurMat;
    u.tDiffuse.value = sharp.texture; u.uDir.value.set(1, 0);
    renderer.setRenderTarget(this.rtA); this.quad.render(renderer);
    u.tDiffuse.value = this.rtA.texture; u.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.rtSoft); this.quad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    renderer.setClearColor(prevClear, prevAlpha);
    this.quad.material = this.compMat;
    const c = this.compMat.uniforms;
    c.tA.value = src; c.tB.value = sharp.texture; c.tC.value = this.rtSoft.texture;
    c.uAmt.value = this.amount;
    c.uFocus.value.copy(this.focus);
    c.uDof.value = this.dof;
    c.uR0.value = this.r0 ?? 0.16;
    this.quad.render(renderer);
  }
  dispose() {
    this.rtA.dispose(); this.rtB.dispose(); this.rtScene.dispose(); this.rtSoft.dispose(); this.rtAO.dispose();
    this.rtDepth.dispose(); this.depthMat.dispose();
    if (this.ao) this.ao.dispose();
    this.blurMat.dispose(); this.compMat.dispose(); this.quad.dispose();
  }
}

/* ------------------------------------------------------------------ parts */

const G = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };
function add(parent, geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}
function tube(points, radius, matName, seg = 24, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V3(...p))));
  const g = new THREE.TubeGeometry(curve, seg, radius, radial, false);
  return new THREE.Mesh(g, mat(matName));
}

function applyPlanarUV(geo, R, span = 0.495) {
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const invR = 1 / Math.max(1e-4, R);
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, 0.5 + span * pos.getX(i) * invR, 0.5 + span * pos.getZ(i) * invR);
  }
  uv.needsUpdate = true;
}

/* A lathe from [r, y] pairs. */
function lathe(pts, matName, seg = 56) {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
  g.computeVertexNormals();
  if (matName === 'ceramicWhite') {
    let maxR = 1e-4;
    for (let i = 0; i < pts.length; i++) if (pts[i][0] > maxR) maxR = pts[i][0];
    applyPlanarUV(g, maxR, 0.495);
  }
  const m = new THREE.Mesh(g, mat(matName));
  // the wall's cross-section, for the clipping check (cookclip_slimshi.js)
  m.userData.prof = pts.map(([r, y]) => [r, y]);
  return m;
}

/* ---------- the wet board ---------- */
function cuttingBoard(L) {
  const g = new THREE.Group();
  g.name = 'cuttingBoard';
  const w = clamp(L * 1.16, 0.34, 0.66), d = clamp(L * 0.66, 0.22, 0.46);
  const slab = new THREE.Mesh(new RoundedBoxGeometry(w, 0.045, d, 3, 0.012), mat('board'));
  slab.position.y = 0.0225;
  slab.castShadow = slab.receiveShadow = true;
  g.add(slab);
  /* the scanned board (a worn wooden block) when it has loaded; the slab stays as the solid the
     clip check measures, hidden under it */
  const scanHolder = new THREE.Group();
  const fallbackRims = [];
  g.add(scanHolder);
  const takeOverWithScan = () => {
    slab.visible = false;
    slab.castShadow = false;
    slab.receiveShadow = false;
    fallbackRims.forEach((o) => { if (o.parent) o.parent.remove(o); });
  };
  // the end grain stripes on the rim: a second thin material at the cut ends
  for (const s of [-1, 1]) fallbackRims.push(add(g, new THREE.BoxGeometry(0.004, 0.043, d * 0.985), mat('boardEdge'), s * w * 0.5, 0.0225, 0));
  attachScanInBox(scanHolder, 'wooden_cutting_board', w, 0.045, d, { onAttach: takeOverWithScan });
  g.userData.top = 0.045;
  g.userData.w = w; g.userData.d = d;
  return g;
}

/* ---------- knife ---------- */
function chefKnife() {
  const g = new THREE.Group();
  g.name = 'chefKnife';
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.0);
  sh.lineTo(0.004, 0.006);
  sh.bezierCurveTo(0.06, 0.004, 0.14, 0.002, 0.196, 0.016);
  sh.lineTo(0.205, 0.026);
  sh.bezierCurveTo(0.19, 0.036, 0.15, 0.046, 0.09, 0.0505);
  sh.lineTo(0.006, 0.052);
  sh.lineTo(0, 0.0);
  // The bevel follows the curved blade outline all the way around the tip.
  const bladeGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.0022, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0005, bevelSegments: 2, curveSegments: 18 });
  const blade = new THREE.Mesh(bladeGeo, [mat('blade'), mat('bladeSpine')]);
  blade.position.z = -0.0011;
  blade.castShadow = true;
  g.add(blade);
  /* the handle runs in line with the spine, not the middle of the blade: the drop from handle
     to edge is what lets the knuckles clear the board while the whole edge is on it */
  const HY = 0.037;
  const bolster = add(g, new RoundedBoxGeometry(0.012, 0.04, 0.014, 2, 0.002), mat('steelDark'), -0.005, 0.032, 0);
  bolster.rotation.z = 0.02;
  const handle = add(g, new RoundedBoxGeometry(0.115, 0.024, 0.017, 3, 0.007), mat('woodgrain'), -0.069, HY, 0);
  handle.rotation.z = 0.02;
  for (const x of [-0.045, -0.095]) {
    const rivet = add(g, new THREE.CylinderGeometry(0.0035, 0.0035, 0.019, 12), mat('steel'), x, HY, 0);
    rivet.rotation.x = Math.PI / 2;
  }
  g.userData.len = 0.2;
  g.userData.handle = { c: V3(-0.074, HY, 0), axis: V3(1, 0, 0), up: V3(0, 0.35, 1).normalize(), r: 0.0098, kind: 'knife' };
  return g;
}

function honingSteel() {
  const g = new THREE.Group();
  g.name = 'honingSteel';
  const rod = add(g, new THREE.CylinderGeometry(0.0055, 0.0045, 0.24, 14), mat('steel'), 0, 0.12, 0);
  rod.rotation.z = 0.0;
  add(g, new THREE.CylinderGeometry(0.0075, 0.0075, 0.02, 12), mat('blackSteel'), 0, 0.25, 0);
  const h = add(g, new THREE.CylinderGeometry(0.011, 0.013, 0.1, 14), mat('woodgrain'), 0, -0.045, 0);
  add(g, new THREE.CylinderGeometry(0.0125, 0.0125, 0.006, 14), mat('brass'), 0, 0.006, 0);
  return g;
}

/* ---------- a folded towel ---------- */
function towel(w = 0.2, d = 0.26) {
  const g = new THREE.Group();
  g.name = 'towel';
  const m = mat('cloth');
  const a = add(g, new RoundedBoxGeometry(w, 0.02, d, 2, 0.008), m, 0, 0.012, 0);
  const b = add(g, new RoundedBoxGeometry(w * 0.95, 0.018, d * 0.5, 2, 0.008), m, 0, 0.03, -d * 0.2);
  b.rotation.x = -0.03;
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.0025, 0.021, d * 0.99), m, s * w * 0.5, 0.012, 0);
  return g;
}

/* ---------- herbs, slivers ---------- */
/* Tapered ribbon geometry along a 3D curve: flattened cross-section, pinched smoothly at both ends */
function ribbonTube(pts, rx, ry, matName, seg = 20, rad = 6) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, seg, 1, rad, false);
  const pa = geo.attributes.position, ring = rad + 1;
  const c = V3(), d = V3();
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    curve.getPoint(u, c);
    const tp = Math.sin(Math.PI * clamp(u * 0.92 + 0.04)) * 0.78 + 0.22;
    const w = rx * tp, th = ry * tp;
    for (let j = 0; j < ring; j++) {
      const k = i * ring + j;
      d.set(pa.getX(k) - c.x, pa.getY(k) - c.y, pa.getZ(k) - c.z);
      pa.setXYZ(k, c.x + d.x * w, c.y + d.y * th, c.z + d.z * w);
    }
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(matName));
  m.castShadow = true;
  m.userData.noClip = true;
  return m;
}
/* julienne: gracefully curled emerald scallion ribbon (打卷青葱丝), fine translucent golden ginger
   thread (细嫩姜丝), or curled crimson chilli thread (红椒丝), with tapered knife-cut tips */
function thread(len, r, matName) {
  const g = new THREE.Group();
  g.userData.noClip = true;
  const sgn = Math.random() < 0.5 ? -1 : 1;
  const isScallion = matName === 'herb' || matName === 'herbPale';
  const isGinger = matName === 'ginger';
  const curl = isScallion ? rand(0.0055, 0.011) * sgn : isGinger ? rand(0.0018, 0.0045) * sgn : rand(0.0042, 0.0085) * sgn;
  const lift = isGinger ? rand(0.0008, 0.0022) : rand(0.0014, 0.0036);
  const pts = isScallion
    ? [
      V3(-len * 0.46, 0.0005, -curl * 0.85),
      V3(-len * 0.30, lift * 0.75, curl * 0.55),
      V3(-len * 0.08, lift, curl * 0.18),
      V3(len * 0.14, lift * 0.88, -curl * 0.32),
      V3(len * 0.36, lift * 0.52, -curl * 0.95),
      V3(len * 0.44, 0.0009, -curl * 0.25)
    ]
    : [
      V3(-len * 0.48, 0.0002, -curl * 0.35),
      V3(-len * 0.16, lift, curl * 0.55),
      V3(len * 0.18, lift * 0.75, curl),
      V3(len * 0.48, 0.0003, curl * 0.3)
    ];
  const rx = isScallion ? r * 1.18 : r * 0.92;
  const ry = isScallion ? r * 0.48 : r * 0.68;
  g.add(ribbonTube(pts, rx, ry, matName, isScallion ? 22 : 16, 6));
  return g;
}
/* A ribbon of curled scallion, translucent ginger, or crimson chilli conformed onto a fish's flank:
   follows F.top along its belly while letting the julienned ends curl delicately in the steam & oil. */
function threadOnFish(F, x0, z0, ang, len, r, matName, lift = 0.0006) {
  const g = new THREE.Group();
  g.userData.noClip = true;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sgn = Math.random() < 0.5 ? -1 : 1;
  const isScallion = matName === 'herb' || matName === 'herbPale';
  const isChilli = matName === 'chilli';
  const curlAmp = isScallion ? rand(0.0038, 0.0072) * sgn : isChilli ? rand(0.0028, 0.0052) * sgn : rand(0.0012, 0.0026) * sgn;
  const pts = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = t - 0.5;
    // S-curl lateral offset for ice-curled scallion & chilli julienne
    const lat = isScallion
      ? Math.sin(u * Math.PI * 1.85) * curlAmp
      : Math.sin(t * Math.PI) * curlAmp * 0.65;
    const x = x0 + cs * len * u - sn * lat;
    const z = z0 + sn * len * u + cs * lat;
    let y = F.top ? F.top(x, z) : null;
    if (y == null) y = F.top ? F.top(x * 0.92, z * 0.92) : null;
    if (y == null) return null;
    const endCurlY = (isScallion || isChilli) ? Math.pow(Math.abs(u) * 2, 2.4) * 0.0016 : Math.sin(t * Math.PI) * 0.0004;
    pts.push(V3(x, y + lift + endCurlY, z));
  }
  const rx = isScallion ? r * 1.18 : r * 0.94;
  const ry = isScallion ? r * 0.46 : r * 0.66;
  g.add(ribbonTube(pts, rx, ry, matName, 20, 6));
  return g;
}
/* Cantonese "三丝" finish on a steamed fish: gracefully curled emerald scallion ribbons (打卷青葱丝),
   fine translucent golden ginger threads (细嫩姜丝), and curled crimson chilli threads (红椒丝) */
function shredBand(F, { n = 54, t0 = 16.9, spread = 0.16 } = {}) {
  const out = [];
  void spread;
  for (let i = 0; i < n; i++) {
    const kind = i < n * 0.48 ? (Math.random() < 0.28 ? 'herbPale' : 'herb') : i < n * 0.78 ? 'ginger' : 'chilli';
    const u = rand(-0.40, 0.38), v = (rand(-0.5, 0.5) + rand(-0.5, 0.5)) * 0.32;
    const x = u * F.len, z = v * F.w;
    const ang = rand(-0.38, 0.38) + (Math.random() < 0.22 ? Math.PI * 0.45 * (Math.random() < 0.5 ? 1 : -1) : 0);
    const len = kind === 'chilli' ? rand(0.028, 0.042) : kind === 'ginger' ? rand(0.030, 0.044) : rand(0.032, 0.050);
    const th = threadOnFish(F, x, z, ang, len, kind === 'ginger' ? 0.00068 : 0.00076, kind, 0.0006 + (i % 4) * 0.00022);
    if (!th) continue;
    th.userData.t0 = t0 + Math.random() * 0.32;
    th.userData.rise = 0.05 + Math.random() * 0.03;
    out.push(th);
  }
  return out;
}
function scallionSliver(len = 0.05) { return thread(len * rand(0.85, 1.15), 0.00095, Math.random() < 0.25 ? 'herbPale' : 'herb'); }
function gingerSliver(len = 0.04) { return thread(len * rand(0.85, 1.12), 0.00088, 'ginger'); }
function herbSprig(len = 0.06) {
  const g = new THREE.Group();
  const stem = add(g, new THREE.CylinderGeometry(0.0008, 0.0012, len, 6), mat('herbPale'), len / 2, 0, 0);
  stem.rotation.z = Math.PI / 2;
  // thyme: pairs of small leaves up the stem, smaller toward the tip
  for (let i = 0; i < 9; i++) {
    const u = 0.12 + i * 0.1, sz = 0.0042 * (1.15 - u * 0.6);
    for (const sd of [-1, 1]) {
      const leaf = add(g, new THREE.SphereGeometry(1, 8, 6), mat('herb'), len * u, 0.0015, sd * sz * 1.1);
      leaf.scale.set(sz * 1.9, sz * 0.35, sz);
      leaf.rotation.set(sd * 0.3, sd * 0.5 + rand(-0.2, 0.2), 0);
    }
  }
  return g;
}
/* microgreens: a few fine curved stems, each with two or three small leaf blades, bent, of
   slightly different greens, the light coming through them */
function microGreens(n = 6) {
  const g = new THREE.Group();
  const leafSh = new THREE.Shape();
  leafSh.moveTo(0, 0); leafSh.bezierCurveTo(0.0035, 0.002, 0.004, 0.007, 0, 0.0105); leafSh.bezierCurveTo(-0.004, 0.007, -0.0035, 0.002, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafSh, 8);
  // cup each leaf a little along its midrib
  { const p = leafGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, x * x * 60 + y * y * 8); } leafGeo.computeVertexNormals(); }
  const stemM = new THREE.MeshPhysicalMaterial({ color: 0xa8c870, roughness: 0.45, sheen: 0.4, sheenColor: new THREE.Color(0xe0ffb0) });
  for (let i = 0; i < n; i++) {
    const lm = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setHSL(0.26 + rand(-0.02, 0.03), 0.6, rand(0.26, 0.36)), roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.3, sheen: 0.6, sheenColor: new THREE.Color(0xd8ff9a), side: THREE.DoubleSide, transmission: 0.15, thickness: 0.0004 });
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3), len = rand(0.018, 0.03);
    const tip = V3(Math.cos(a) * len * 0.8, len * rand(0.35, 0.6), Math.sin(a) * len * 0.8);
    const curve = new THREE.CatmullRomCurve3([V3(0, 0, 0), V3(Math.cos(a) * len * 0.3, len * 0.35, Math.sin(a) * len * 0.3), tip]);
    const st = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.00045, 5), stemM); st.castShadow = true; g.add(st);
    const nl = 2 + (i % 2);
    for (let k = 0; k < nl; k++) {
      const l = new THREE.Mesh(leafGeo, lm);
      l.position.copy(tip);
      l.rotation.set(rand(-1.2, -0.4), a + (k - (nl - 1) / 2) * 1.1 + Math.PI / 2, rand(-0.4, 0.4));
      const sc = rand(0.8, 1.25); l.scale.set(sc, sc, sc);
      l.castShadow = true;
      g.add(l);
    }
  }
  return g;
}

const HERO_GARNISH_LAYOUT = Object.freeze([
  { stem: 'cook_garnish_scallion_curls_cutout', w: 0.048, h: 0.036, dx: -0.010, dz: -0.004, yaw: -0.28 },
  { stem: 'cook_garnish_ginger_threads_cutout', w: 0.044, h: 0.026, dx: 0.014, dz: 0.006, yaw: 0.36 },
  { stem: 'cook_garnish_chili_rings_cutout', w: 0.032, h: 0.024, dx: 0.004, dz: -0.012, yaw: -0.12 },
  { stem: 'cook_garnish_cilantro_leaves_cutout', w: 0.038, h: 0.030, dx: 0.018, dz: -0.002, yaw: 0.52 }
]);
const HERO_GARNISH_MAT_CACHE = new Map();

function heroGarnishCutoutMat(stem) {
  if (HERO_GARNISH_MAT_CACHE.has(stem)) return HERO_GARNISH_MAT_CACHE.get(stem);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.74,
    clearcoat: 0.18,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false
  });
  applyOptionalCustomStem(m, 'map', stem, { srgb: true, clampEdge: true, onApply: (mat) => { mat.color.setHex(0xffffff); } });
  applyOptionalCustomStem(m, 'alphaMap', stem, { srgb: false, clampEdge: true });
  m.userData.shared = true;
  HERO_GARNISH_MAT_CACHE.set(stem, m);
  return m;
}

function heroGarnishCutouts(scale = 1) {
  const g = new THREE.Group();
  for (const def of HERO_GARNISH_LAYOUT) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.w * scale, def.h * scale), heroGarnishCutoutMat(def.stem));
    mesh.userData.layout = def;
    mesh.renderOrder = 8;
    g.add(mesh);
  }
  return g;
}

function placeHeroGarnishCutouts(group, F, centerX, centerZ, yaw = 0) {
  if (!group || !F || typeof F.topWorld !== 'function') return;
  const point = V3();
  for (const mesh of group.children) {
    const def = mesh.userData.layout || {};
    const x = centerX + (def.dx || 0);
    const z = centerZ + (def.dz || 0);
    const y = F.topWorld(x, z);
    if (y == null) {
      mesh.visible = false;
      continue;
    }
    mesh.visible = true;
    mesh.position.copy(group.worldToLocal(point.set(x, y + 0.0007, z)));
    mesh.rotation.set(-Math.PI / 2, yaw + (def.yaw || 0), 0, 'YXZ');
  }
}

function applyCookGlazeFinish(mat, { repeat = [1, 1], offset = null, normalScale = 0.24 } = {}) {
  if (!mat) return mat;
  applyOptionalCustomStem(mat, 'map', 'cook_glaze_braised_caramelized_uv', {
    repeat,
    offset,
    srgb: true,
    onApply: (mt) => { if (mt.color) mt.color.setHex(0xffffff); }
  });
  mat.normalMap = customNormalTex(PACK_K_MAPS.cookGlazeHotOilNormal, { repeat, offset, clampEdge: false });
  if (mat.normalScale) mat.normalScale.set(normalScale, normalScale);
  else mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  return mat;
}

function applyCookOilNormal(mat, { repeat = [1, 1], offset = null, normalScale = 0.18 } = {}) {
  if (!mat) return mat;
  mat.normalMap = customNormalTex(PACK_K_MAPS.cookGlazeHotOilNormal, { repeat, offset, clampEdge: false });
  if (mat.normalScale) mat.normalScale.set(normalScale, normalScale);
  else mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  return mat;
}
function chilli() {
  const g = new THREE.Group();
  const body = add(g, new THREE.CapsuleGeometry(0.0055, 0.05, 4, 8), mat('chilli'), 0, 0, 0);
  body.rotation.z = Math.PI / 2.3;
  body.scale.set(1, 1, 0.7);
  add(g, new THREE.CylinderGeometry(0.0016, 0.0022, 0.012, 6), mat('herbPale'), -0.024, 0.019, 0);
  return g;
}
function starAnise() {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const petal = add(g, new THREE.SphereGeometry(0.008, 7, 5), mat('anise'), Math.cos(a) * 0.011, 0.002, Math.sin(a) * 0.011);
    petal.scale.set(1.5, 0.45, 0.75);
    petal.rotation.y = -a;
  }
  add(g, new THREE.SphereGeometry(0.008, 8, 6), mat('anise'), 0, 0.004, 0);
  return g;
}

/* ---------- plate / bowl ---------- */
function plate(r = 0.22) {
  const g = new THREE.Group();
  g.name = 'plate';
  const s = r / 0.22;
  const pts = [[0, 0.003], [0.10, 0.004], [0.145, 0.010], [0.165, 0.020], [0.205, 0.026], [0.218, 0.030], [0.221, 0.034], [0.214, 0.036], [0.2, 0.032], [0.16, 0.024], [0.13, 0.018], [0.06, 0.012], [0, 0.011]];
  const m = lathe(pts, 'ceramicWhite', 64);
  m.scale.setScalar(s);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  g.userData.r = r;
  return g;
}
function deepBowl(r = 0.1) {
  const g = new THREE.Group();
  g.name = 'deepBowl';
  const pts = [[0, 0.002], [0.038, 0.003], [0.055, 0.012], [0.072, 0.036], [0.084, 0.07], [0.09, 0.10], [0.097, 0.112], [0.104, 0.114], [0.106, 0.108], [0.098, 0.088], [0.086, 0.05], [0.066, 0.014], [0.03, 0.006]];
  const celadon = mat('ceramicCream');
  const m = lathe(pts.map(([x, y]) => [x * (r / 0.106), y * (r / 0.106)]), 'ceramicCream', 48);
  let curMat = celadon;
  Object.defineProperty(m, 'material', {
    get() { return curMat; },
    set(v) { curMat = (v && v === MATS.porcelain) ? celadon : v; },
    configurable: true, enumerable: true
  });
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  g.userData.r = r;
  return g;
}

/* ---------- a deep oval fish platter ---------- */
/* Jingdezhen blue-and-white porcelain (lotus & sea-wave motif), long enough for the whole fish:
   planar inner-bottom UV (0.5 + 0.495 * x / R, 0.5 + 0.495 * z / R) stretched to the oval. */
function fishPlatter(rx, rz) {
  const g = new THREE.Group();
  g.name = 'fishPlatter';
  /* Long-waisted Jingdezhen fish platter: a restrained blue-and-white oval with a gently raised
     shoulder and a flatter proud well so a full fish reads long instead of squashed into a bowl. */
  const pts = [[0, 0.004], [0.50, 0.0048], [0.72, 0.0065], [0.84, 0.012], [0.93, 0.024], [0.982, 0.038], [1.0, 0.043], [0.996, 0.050], [0.978, 0.050], [0.94, 0.040], [0.86, 0.024], [0.72, 0.013], [0.48, 0.0105], [0, 0.0102]];
  const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r * rz), y)), 96);
  geo.computeVertexNormals();
  applyPlanarUV(geo, rz, 0.495);
  const mesh = new THREE.Mesh(geo, mat('qinghuaPlatter'));
  mesh.scale.set(rx / rz, 1, 1);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.prof = pts.map(([r, y]) => [r * rz, y]);
  g.add(mesh);
  const goldRim = new THREE.Mesh(new THREE.TorusGeometry(rz * 0.988, 0.0019, 8, 72), mat('rimGold'));
  goldRim.rotation.x = Math.PI / 2;
  goldRim.position.y = 0.0485;
  goldRim.scale.set(rx / rz, 1, 1);
  goldRim.castShadow = false;
  goldRim.receiveShadow = false;
  g.add(goldRim);
  const goldInner = new THREE.Mesh(new THREE.TorusGeometry(rz * 0.942, 0.00105, 6, 64), mat('rimGold'));
  goldInner.rotation.x = Math.PI / 2;
  goldInner.position.y = 0.041;
  goldInner.scale.set(rx / rz, 1, 1);
  g.add(goldInner);
  g.userData.floor = 0.01; g.userData.rx = rx; g.userData.rz = rz;
  return g;
}

/* ---------- bamboo steamer ---------- */
function steamer(r = 0.2, depth = 0.075) {
  const g = new THREE.Group();
  g.name = 'steamer';
  const bm = mat('bamboo');
  // the wall: a woven ring
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.985, depth, 48, 1, true), bm);
  wall.material.side = THREE.DoubleSide;
  wall.position.y = depth / 2;
  wall.castShadow = wall.receiveShadow = true;
  g.add(wall);
  // an outer binding hoop top and bottom
  for (const y of [0.006, depth - 0.006]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r + 0.001, 0.0045, 8, 56), bm);
    hoop.rotation.x = Math.PI / 2; hoop.position.y = y;
    g.add(hoop);
  }
  // the slatted floor
  const floor = add(g, new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.008, 48), bm, 0, 0.008, 0);
  for (let i = 0; i < 9; i++) {
    const x = -r * 0.8 + (i / 8) * r * 1.6;
    const half = Math.sqrt(Math.max(0, r * r - x * x)) * 0.96;
    const slat = add(g, new THREE.BoxGeometry(0.012, 0.004, half * 2), bm, x, 0.014, 0);
  }
  g.userData.r = r; g.userData.depth = depth;
  return g;
}
function steamerLid(r = 0.205) {
  const g = new THREE.Group();
  g.name = 'steamerLid';
  const bm = mat('bamboo');
  const pts = [[r * 0.99, 0], [r * 1.0, 0.006], [r * 0.99, 0.028], [r * 0.92, 0.034], [r * 0.7, 0.045], [r * 0.36, 0.052], [r * 0.1, 0.056], [0, 0.057]];
  const dome = lathe(pts, 'weave', 48);
  dome.castShadow = true;
  g.add(dome);
  // the knob and its cross
  add(g, new THREE.CylinderGeometry(0.016, 0.019, 0.012, 16), bm, 0, 0.062, 0);
  add(g, new THREE.BoxGeometry(0.05, 0.008, 0.014), bm, 0, 0.07, 0);
  g.userData.handle = { c: V3(0, 0.0705, 0), axis: V3(1, 0, 0), up: V3(0, 1, 0), r: 0.0078, kind: 'grip' };
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.005, 8, 56), mat('bamboo'));
  hoop.rotation.x = Math.PI / 2; hoop.position.y = 0.006;
  g.add(hoop);
  g.userData.r = r;
  return g;
}

/* ---------- wok ---------- */
function wok(r = 0.19) {
  const g = new THREE.Group();
  g.name = 'wok';
  const k = r / 0.196;
  const pts = [[0, 0], [0.05, 0.004], [0.09, 0.018], [0.13, 0.045], [0.16, 0.08], [0.178, 0.11], [0.19, 0.128], [0.196, 0.132], [0.2, 0.126], [0.192, 0.112], [0.175, 0.085], [0.15, 0.05], [0.11, 0.024], [0.06, 0.01], [0, 0.006]];
  const w = lathe(pts.map(([x, y]) => [x * k, y * k]), 'wokPatina', 56);
  applyPlanarUV(w.geometry, 0.2 * k, 0.49);
  w.castShadow = true; w.receiveShadow = true;
  g.add(w);
  // two loop handles
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0045, 6, 16, Math.PI * 0.9), mat('steelDark'));
    h.position.set(s * r * 0.86, 0.1 * (r / 0.196), 0);
    h.rotation.set(0, Math.PI / 2, Math.PI * 0.5 * s);
    g.add(h);
  }
  g.userData.r = r;
  return g;
}

/* ---------- pan (steel, straight sided) ---------- */
function fryingPan(r = 0.15) {
  const g = new THREE.Group();
  g.name = 'fryingPan';
  const pts = [[0, 0.004], [r * 0.25, 0.006], [r * 0.7, 0.012], [r * 0.95, 0.02], [r, 0.055], [r * 1.005, 0.06], [r * 0.99, 0.062], [r * 0.93, 0.02], [r * 0.6, 0.012], [r * 0.2, 0.008], [0, 0.007]];
  const m = lathe(pts, 'steelDark', 56);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  const h = add(g, new THREE.CylinderGeometry(0.011, 0.013, 0.19, 12), mat('blackSteel'), r + 0.085, 0.05, 0);
  h.rotation.z = Math.PI / 2;
  g.userData.r = r;
  g.userData.handle = { c: V3(r + 0.105, 0.05, 0), axis: V3(-1, 0, 0), up: V3(0, 1, 0), r: 0.012, kind: 'grip' };
  return g;
}

/* ---------- sandwich of a shallow oil pan ---------- */
function oilPan(r = 0.22, depth = 0.055) {
  const g = new THREE.Group();
  g.name = 'oilPan';
  const pts = [[0, 0.004], [r * 0.4, 0.005], [r * 0.85, 0.012], [r * 0.97, 0.024], [r, depth], [r * 1.02, depth + 0.006], [r * 0.97, depth + 0.006], [r * 0.94, 0.03], [r * 0.5, 0.012], [r * 0.1, 0.009], [0, 0.008]];
  const m = lathe(pts, 'blackSteel', 56);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  for (const s of [-1, 1]) {
    const ear = add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10), mat('steelDark'), s * r * 1.0, depth * 0.6, 0);
    ear.rotation.z = 0;
  }
  g.userData.r = r; g.userData.depth = depth;
  return g;
}

/* ---------- gas ring ---------- */
function gasRing(r = 0.3) {
  const g = new THREE.Group();
  g.name = 'gasRing';
  // Heavy cast-iron outer & inner support rings
  add(g, new THREE.TorusGeometry(r * 0.58, 0.014, 10, 48), mat('iron'), 0, 0.012, 0).rotation.x = Math.PI / 2;
  add(g, new THREE.TorusGeometry(r * 0.35, 0.009, 10, 40), mat('iron'), 0, 0.012, 0).rotation.x = Math.PI / 2;
  // Machined CNC brass multi-port burner cap & simmer crown in center
  add(g, new THREE.CylinderGeometry(r * 0.30, r * 0.33, 0.014, 36), mat('blackSteel'), 0, 0.014, 0);
  const outerBrass = add(g, new THREE.TorusGeometry(r * 0.275, 0.0065, 10, 44), mat('brass'), 0, 0.023, 0);
  outerBrass.rotation.x = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(r * 0.115, r * 0.125, 0.008, 32), mat('brass'), 0, 0.024, 0);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const slot = add(g, new THREE.BoxGeometry(0.0022, 0.004, 0.008), mat('blackSteel'), Math.cos(a) * r * 0.278, 0.025, Math.sin(a) * r * 0.278);
    slot.rotation.y = -a;
  }
  // Six bevelled cast-iron pot support arms
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const arm = new THREE.Group();
    arm.rotation.y = -a;
    add(arm, new RoundedBoxGeometry(0.012, 0.044, r * 0.28, 2, 0.0025), mat('iron'), 0, 0.028, r * 0.50);
    g.add(arm);
  }
  // Venturi burner bowl below
  add(g, new THREE.CylinderGeometry(r * 0.3, r * 0.36, 0.056, 24), mat('iron'), 0, -0.024, 0);
  g.userData.r = r;
  return g;
}

/* ---------- wire rack ---------- */
function wireRack(w = 0.26, d = 0.18) {
  const g = new THREE.Group();
  g.name = 'wireRack';
  const m = mat('steel');
  const y = 0.03;
  for (let i = 0; i < 9; i++) {
    const x = -w / 2 + (i / 8) * w;
    const bar = add(g, new THREE.CylinderGeometry(0.0016, 0.0016, d, 6), m, x, y, 0);
    bar.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 6; i++) {
    const z = -d / 2 + (i / 5) * d;
    const bar = add(g, new THREE.CylinderGeometry(0.0016, 0.0016, w, 6), m, 0, y - 0.001, z);
    bar.rotation.z = Math.PI / 2;
  }
  for (const s of [-1, 1]) {
    const f = add(g, new THREE.BoxGeometry(0.004, y, 0.004), m, s * w / 2, y / 2, -d / 2);
    const f2 = add(g, new THREE.BoxGeometry(0.004, y, 0.004), m, s * w / 2, y / 2, d / 2);
  }
  return g;
}

/* ---------- spider skimmer ---------- */
/* An oval wire spider big enough for the whole fish: a rim of heavy wire, a shallow basket
   woven of fine wire (a real grid of wires, cut to the oval), spokes from the neck, and a
   bamboo handle. The basket floor is `floor` below the rim; a fish lies in it. */
let wireTex = null;
function wireMeshTex() {
  if (wireTex) return wireTex;
  const [c, g] = makeCanvas(256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#fff'; g.lineWidth = 2.2;
  for (let i = 0; i <= 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  wireTex = new THREE.CanvasTexture(c);
  wireTex.wrapS = wireTex.wrapT = THREE.RepeatWrapping;
  wireTex.anisotropy = 8;
  return wireTex;
}
function spider(rx = 0.13, rz = 0.08, depth = 0.026) {
  const g = new THREE.Group();
  g.name = 'spider';
  // the basket: an elliptic bowl, wires drawn by an alpha grid at about 9 mm pitch
  const NU = 40, NV = 10, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const r = j / NV;
    for (let i = 0; i <= NU; i++) {
      const a = (i / NU) * Math.PI * 2;
      const x = Math.cos(a) * rx * r, z = Math.sin(a) * rz * r;
      const y = -depth * (1 - r * r);
      pos.push(x, y, z); uv.push(x / 0.009 / 16 * 1, z / 0.009 / 16);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bg.setIndex(idx); bg.computeVertexNormals();
  const wm = new THREE.MeshStandardMaterial({ color: 0xb8bec4, metalness: 0.95, roughness: 0.38, alphaMap: wireMeshTex(), alphaTest: 0.5, side: THREE.DoubleSide });
  const basket = new THREE.Mesh(bg, wm);
  basket.castShadow = true;
  g.add(basket);
  // heavy rim and a few spokes from the neck
  const rimPts = [];
  for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; rimPts.push(V3(Math.cos(a) * rx, 0, Math.sin(a) * rz)); }
  const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 96, 0.0024, 8, true), mat('steel'));
  rim.castShadow = true; g.add(rim);
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const r = 1 - k / 12;
      const ang = -Math.PI / 2 + a * r;
      pts.push(V3(Math.cos(ang) * rx * r, -depth * (1 - r * r) - 0.0012, Math.sin(ang) * rz * r));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0012, 5), mat('steel')));
  }
  // the neck: twisted wire up to the handle
  const neck = new THREE.CatmullRomCurve3([V3(0, 0, -rz), V3(0, 0.012, -rz - 0.03), V3(0, 0.03, -rz - 0.08), V3(0, 0.045, -rz - 0.13)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(neck, 20, 0.0032, 8, false), mat('steel')));
  const hl = 0.2;
  const hdl = add(g, new THREE.CylinderGeometry(0.0105, 0.0115, hl, 14), mat('bamboo'), 0, 0.045 + 0.0125, -rz - 0.13 - hl / 2 + 0.01);
  hdl.rotation.x = Math.PI / 2 - 0.125;
  // bamboo nodes
  for (const k of [0.25, 0.7]) add(g, new THREE.TorusGeometry(0.0112, 0.0016, 6, 16), mat('bamboo'), 0, 0.045 + 0.0125 + 0.0125 * (k - 0.05) * 0, -rz - 0.13 - hl * k + 0.01);
  const hc = V3(0, 0.045 + 0.0125 - 0.006, -rz - 0.13 - hl * 0.55);
  g.userData.handle = { c: hc, axis: V3(0, -0.025, 1).normalize(), up: V3(0, 1, 0), r: 0.011, kind: 'grip' };
  g.userData.floor = -depth;
  g.userData.rx = rx; g.userData.rz = rz;
  return g;
}

/* ---------- earthenware sand pot ---------- */
function sandPot(r = 0.185, h = 0.15) {
  const g = new THREE.Group();
  g.name = 'sandPot';
  const k = h / 0.15;
  const pts = [[0, 0.004], [r * 0.5, 0.008 * k], [r * 0.8, 0.03 * k], [r * 0.97, 0.07 * k], [r * 0.99, 0.1 * k], [r * 0.9, 0.13 * k], [r * 0.82, h], [r * 0.86, h + 0.008], [r * 0.84, h + 0.004], [r * 0.8, 0.09 * k], [r * 0.78, 0.02 * k], [r * 0.4, 0.006 * k], [0, 0.006 * k]];
  const pot = lathe(pts, 'clay', 56);
  pot.castShadow = pot.receiveShadow = true;
  g.add(pot);
  // two small ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 14, Math.PI), mat('clay'));
    ear.position.set(s * r * 0.85, h * 0.86, 0);
    ear.rotation.set(0, Math.PI / 2, s * Math.PI * 0.5);
    ear.castShadow = true;
    g.add(ear);
  }
  g.userData.r = r; g.userData.h = h;
  return g;
}
function potLid(r = 0.168) {
  const g = new THREE.Group();
  g.name = 'potLid';
  const pts = [[r * 0.98, 0], [r, 0.006], [r * 0.96, 0.014], [r * 0.8, 0.024], [r * 0.5, 0.032], [r * 0.2, 0.036], [0, 0.037]];
  const lid = lathe(pts, 'clay', 48);
  lid.castShadow = true;
  g.add(lid);
  add(g, new THREE.SphereGeometry(0.016, 12, 8), mat('clay'), 0, 0.04, 0).scale.set(1, 0.7, 1);
  g.userData.handle = { c: V3(0, 0.042, 0), axis: V3(1, 0, 0), up: V3(0, 1, 0), r: 0.0145, kind: 'wide' };
  g.userData.r = r;
  return g;
}

/* ---------- clay stove ---------- */
function clayStove(r = 0.24) {
  /* A tapered fired-clay hearth drum with a REAL recessed arched firebox opening cut into the
     front wall, soot-darkened vaulted chamber inside, iron grate, and a glowing charcoal ember bed
     mapped with cook_charcoal_ember_glow_bed_slimshi.jpg (ZERO flat black PlaneGeometry stickers!). */
  const g = new THREE.Group();
  g.name = 'clayStove';
  const prof = [
    [r * 1.04, 0], [r * 1.05, 0.014], [r * 1.01, 0.045], [r * 0.96, 0.118],
    [r * 0.92, 0.165], [r * 0.9, 0.2], [r * 0.92, 0.228], [r * 0.96, 0.236],
    [r * 0.95, 0.246], [r * 0.8, 0.248], [r * 0.74, 0.236], [r * 0.7, 0.2]
  ];
  // Build upper unbroken ring (y >= 0.118) + lower C-drum leaving a clean front hearth opening around +z
  const mouthHalfAng = 0.34; // ~39° opening centered at +z (LatheGeometry phi = 0 is +x, +z is phi = 3*PI/2 or PI/2)
  // Note: Three.js LatheGeometry: x = r * sin(phi), z = r * cos(phi), so phi = 0 is +z!
  const lowerPts = prof.slice(0, 5).map(([rad, yy]) => new THREE.Vector2(Math.max(1e-4, rad), yy));
  const upperPts = prof.slice(3).map(([rad, yy]) => new THREE.Vector2(Math.max(1e-4, rad), yy));

  const lowerGeo = new THREE.LatheGeometry(lowerPts, 48, mouthHalfAng, Math.PI * 2 - mouthHalfAng * 2);
  lowerGeo.computeVertexNormals();
  const lowerMesh = new THREE.Mesh(lowerGeo, mat('clay'));
  lowerMesh.castShadow = lowerMesh.receiveShadow = true;
  lowerMesh.material.side = THREE.DoubleSide;
  g.add(lowerMesh);

  const upperGeo = new THREE.LatheGeometry(upperPts, 56);
  upperGeo.computeVertexNormals();
  const upperMesh = new THREE.Mesh(upperGeo, mat('clay'));
  upperMesh.castShadow = upperMesh.receiveShadow = true;
  upperMesh.userData.prof = prof.map(([rad, yy]) => [rad, yy]);
  g.add(upperMesh);

  const mouthW = Math.sin(mouthHalfAng) * r * 1.01 * 2;
  const mouthH = 0.114;
  const frontZ = Math.cos(mouthHalfAng) * r * 0.99;

  // Recessed soot-lined brick firebox vault extending deep inside the clay drum
  const sootMat = new THREE.MeshStandardMaterial({ color: 0x160f0c, roughness: 0.95, side: THREE.DoubleSide });
  sootMat.userData.shared = true;
  const vaultDepth = r * 1.15;
  const vaultGeo = new THREE.CylinderGeometry(mouthW * 0.52, mouthW * 0.55, vaultDepth, 24, 1, false, 0, Math.PI);
  {
    const vp = vaultGeo.attributes.position;
    const hScale = (mouthH - 0.012) / Math.max(1e-4, mouthW * 0.52);
    for (let i = 0; i < vp.count; i++) {
      const cx = vp.getX(i), cy = vp.getY(i), cz = vp.getZ(i);
      // Cylinder theta in [0, PI] has cx >= 0 and cz in [-R, +R]: map cz -> X, cx -> +Y dome, cy -> Z tunnel!
      vp.setXYZ(i, cz, cx * hScale, cy);
    }
    vaultGeo.computeVertexNormals();
  }
  const vault = new THREE.Mesh(vaultGeo, sootMat);
  vault.position.set(0, 0.012, frontZ - vaultDepth * 0.48);
  vault.userData.noClip = true;
  g.add(vault);

  // Hearth ash-floor slab inside the stove
  const ashFloor = add(g, new THREE.CylinderGeometry(r * 0.92, r * 0.98, 0.014, 32), sootMat, 0, 0.007, 0);
  ashFloor.userData.noClip = true;

  // Sculpted terracotta brick arch frame & threshold sill around the recessed fire mouth
  const archR = mouthW * 0.5;
  const archRing = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.013, 10, 28, Math.PI), mat('clay'));
  archRing.position.set(0, 0.056, frontZ + 0.004);
  archRing.castShadow = archRing.receiveShadow = true;
  archRing.userData.noClip = true;
  g.add(archRing);
  for (const sgn of [-1, 1]) {
    const jamb = add(g, new RoundedBoxGeometry(0.024, 0.062, 0.036, 2, 0.005), mat('clay'), sgn * archR, 0.031, frontZ - 0.002);
    jamb.userData.noClip = true;
  }
  const sill = add(g, new RoundedBoxGeometry(mouthW + 0.038, 0.014, 0.048, 2, 0.004), mat('clay'), 0, 0.007, frontZ + 0.008);
  sill.userData.noClip = true;

  // Mounded glowing charcoal ember bed inside the recessed chamber (cook_charcoal_ember_glow_bed_slimshi.jpg)
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x3b241a, roughness: 0.88, metalness: 0.05,
    emissive: new THREE.Color(0xff5a14), emissiveIntensity: 2.35
  });
  applyCustomMap(emberMat, 'map', 'cook_charcoal_ember_glow_bed_slimshi.jpg', { repeat: [1.4, 1.4], srgb: true });
  applyCustomMap(emberMat, 'emissiveMap', 'cook_charcoal_ember_glow_bed_slimshi.jpg', { repeat: [1.4, 1.4], srgb: true });
  applyCustomMap(emberMat, 'bumpMap', 'cook_charcoal_ember_glow_bed_slimshi.jpg', { repeat: [1.4, 1.4], srgb: false, onApply: (mt) => { mt.bumpScale = 0.004; } });

  const bedGeo = new THREE.SphereGeometry(r * 0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const bp = bedGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const crag = 1 + 0.14 * Math.sin(x * 85 + z * 65) + 0.09 * Math.cos(x * 150 - z * 120);
    bp.setXYZ(i, x * 0.92, y * 0.32 * crag, z * 1.05);
  }
  bedGeo.computeVertexNormals();
  const emberBed = new THREE.Mesh(bedGeo, emberMat);
  emberBed.position.set(0, 0.010, frontZ - r * 0.44);
  emberBed.userData.noClip = true;
  g.add(emberBed);

  // Scattered 3D glowing charcoal lumps & forged iron fire-grate bars at the recessed mouth
  const lumpGeo = new THREE.DodecahedronGeometry(1, 0);
  const lumpIm = new THREE.InstancedMesh(lumpGeo, emberMat, 26);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), eu = new THREE.Euler();
  for (let i = 0; i < 26; i++) {
    const a = (i * 2.399) % (Math.PI * 2), rr = Math.sqrt((i + 0.4) / 26) * r * 0.46;
    const sc = (0.011 + (i % 4) * 0.0035) * (r / 0.24);
    q4.setFromEuler(eu.set(i * 1.1, i * 2.3, i * 0.7));
    m4.compose(V3(Math.cos(a) * rr * 0.85, 0.022 + (1 - rr / (r * 0.5)) * 0.024, frontZ - r * 0.36 + Math.sin(a) * rr * 0.8), q4, V3(sc * 1.2, sc * 0.8, sc));
    lumpIm.setMatrixAt(i, m4);
  }
  lumpIm.userData.noClip = true;
  g.add(lumpIm);

  for (let k = -1; k <= 1; k++) {
    const bar = add(g, new THREE.CylinderGeometry(0.0026, 0.0026, mouthW * 0.88, 8), mat('iron'), 0, 0.024 + (k + 1) * 0.008, frontZ - 0.016 - Math.abs(k) * 0.006);
    bar.rotation.z = Math.PI / 2;
    bar.userData.noClip = true;
  }

  // Warm recessed hearth PointLight illuminating the sill, embers, and kitchen counter
  const hearthLight = new THREE.PointLight(0xff6e24, 0.95, 1.15, 1.7);
  hearthLight.position.set(0, 0.052, frontZ - r * 0.16);
  g.add(hearthLight);

  g.userData.mouthZ = frontZ;
  g.userData.emberMat = emberMat;
  g.userData.hearthLight = hearthLight;
  g.userData.breathe = (t) => {
    const pulse = 0.88 + 0.18 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 0.8) + 0.08 * Math.sin(t * 19.0);
    emberMat.emissiveIntensity = 2.15 * pulse;
    hearthLight.intensity = 0.92 * pulse;
  };
  return g;
}

/* ---------- basting spoon ---------- */
/* A deep oval bowl pressed from sheet, a flat handle that rises from its heel and widens to
   the grip. Bowl at the origin, handle toward +z. The bowl's liquid is a child (`fill`). */
function spoon(len = 0.2) {
  const g = new THREE.Group();
  g.name = 'spoon';
  const bw = 0.03, bl = 0.042, bd = 0.016;
  const NU = 44, NV = 18, pos = [], idx = [], buv = [];
  for (let j = 0; j <= NV; j++) {
    const r = j / NV;
    for (let i = 0; i <= NU; i++) {
      const a = (i / NU) * Math.PI * 2;
      pos.push(Math.cos(a) * bw * r, -bd * Math.pow(1 - r * r, 0.75), Math.sin(a) * bl * r - 0.004 * r);
      buv.push(0.5 + Math.cos(a) * r * 0.5, 0.5 + Math.sin(a) * r * 0.5);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  // pressed and polished: no brushed grain, which on a bowl's round uv reads as rings
  const polished = new THREE.MeshPhysicalMaterial({ color: 0xd6d9dd, metalness: 1, roughness: 0.16, clearcoat: 0.3, clearcoatRoughness: 0.1, side: THREE.DoubleSide });
  const bowl = new THREE.Mesh(geo, polished);
  bowl.castShadow = true; g.add(bowl);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.0011 / 0.035, 6, 48), polished);
  // the ring is scaled to the bowl's oval; its tube stays a 1 mm wire in every direction
  lip.rotation.x = Math.PI / 2; lip.scale.set(bw, bl, 0.035); lip.position.z = -0.004;
  g.add(lip);
  // the handle: a flat strap with a rounded section, rising then running level
  const curve = new THREE.CatmullRomCurve3([V3(0, 0.0, bl - 0.006), V3(0, 0.012, bl + 0.025), V3(0, 0.03, bl + 0.07), V3(0, 0.036, len)]);
  const hm = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 1, 10, false), polished);
  // squash the tube into a strap that widens toward the end
  {
    const p = hm.geometry.attributes.position, N = 29, R = 11;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), c = curve.getPoint(t);
      const w = lerp(0.0045, 0.0085, smoothstep01(t)), th = lerp(0.0028, 0.0034, t);
      for (let j = 0; j < R; j++) {
        const k = i * R + j, d = V3(p.getX(k), p.getY(k), p.getZ(k)).sub(c);
        p.setXYZ(k, c.x + d.x * w, c.y + d.y * th, c.z + d.z * th);
      }
    }
    p.needsUpdate = true; hm.geometry.computeVertexNormals();
  }
  hm.castShadow = true; g.add(hm);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshPhysicalMaterial({ color: 0xd89a30, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.92 }));
  fill.rotation.x = -Math.PI / 2; fill.scale.set(bw * 0.86, bl * 0.86, 1); fill.position.set(0, -0.004, -0.004);
  fill.visible = false;
  g.add(fill);
  g.userData.fill = fill;
  g.userData.handle = { c: V3(0, 0.034, len - 0.045), axis: V3(0, -0.01, -1).normalize(), up: V3(0, 1, 0), r: 0.0065, kind: 'grip' };
  return g;
}

/* plating tweezers: two tapered steel blades joined at the back */
function tweezers(len = 0.2) {
  const g = new THREE.Group();
  g.name = 'tweezers';
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(len, -0.0025); sh.lineTo(len, 0.0025); sh.lineTo(0, 0.004); sh.lineTo(0, 0);
    const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.0012, bevelEnabled: false }), mat('steel'));
    b.rotation.x = Math.PI / 2; b.position.set(0, s * 0.002, 0);
    b.rotation.z = s * 0.02;
    b.castShadow = true;
    g.add(b);
  }
  g.userData.handle = { c: V3(len * 0.55, 0, 0), axis: V3(-1, 0, 0), up: V3(0, 0, -1), r: 0.0045, kind: 'grip' };
  g.userData.tip = V3(-0.0, 0, 0);
  return g;
}

/* ---------- slate & sashimi bamboo mat ---------- */
function slateTile(w = 0.34, d = 0.24) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, 0.012, d, 2, 0.003), mat('slateMat'));
  m.position.y = 0.006;
  m.castShadow = m.receiveShadow = true;
  const matRunner = new THREE.Mesh(new RoundedBoxGeometry(w + 0.044, 0.0016, d + 0.034, 2, 0.0008), mat('bambooMat'));
  matRunner.position.y = -0.0051;
  matRunner.receiveShadow = true;
  matRunner.userData.noClip = true;
  m.add(matRunner);
  return m;
}

function woodenClip() {
  const g = new THREE.Group();
  g.name = 'woodenClip';
  const m = mat('woodgrain');
  for (const s of [-1, 1]) {
    const arm = add(g, new RoundedBoxGeometry(0.062, 0.008, 0.009, 2, 0.002), m, 0, s * 0.004, 0);
    arm.rotation.z = s * 0.03;
  }
  add(g, new THREE.TorusGeometry(0.006, 0.0014, 5, 12), mat('steel'), -0.026, 0, 0).rotation.y = Math.PI / 2;
  return g;
}

/* ---------- fish spatula ---------- */
/* A slotted fish slice: a thin flexible blade with a bevelled front edge and long slots, an
   offset neck, a wooden handle with two rivets. Blade flat at y = 0 along +z. */
function spatula() {
  const g = new THREE.Group();
  g.name = 'spatula';
  const W = 0.078, Lb = 0.13;
  const sh = new THREE.Shape();
  sh.moveTo(-W * 0.42, 0); sh.lineTo(W * 0.42, 0);
  sh.lineTo(W * 0.5, Lb * 0.86); sh.quadraticCurveTo(W * 0.48, Lb, W * 0.3, Lb);
  sh.lineTo(-W * 0.42, Lb); sh.quadraticCurveTo(-W * 0.52, Lb * 0.98, -W * 0.5, Lb * 0.86); sh.lineTo(-W * 0.42, 0);
  for (let i = 0; i < 5; i++) {
    const x = -W * 0.3 + i * W * 0.15, hole = new THREE.Path();
    const y0 = Lb * 0.18, y1 = Lb * 0.78, r = 0.0026;
    hole.moveTo(x - r, y0); hole.lineTo(x - r, y1); hole.absarc(x, y1, r, Math.PI, 0, true); hole.lineTo(x + r, y0); hole.absarc(x, y0, r, 0, Math.PI, true);
    sh.holes.push(hole);
  }
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.0014, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 10 });
  bg.rotateX(Math.PI / 2);   // shape y → +z, extrude → -y
  bg.translate(0, 0.0014, 0);
  const blade = new THREE.Mesh(bg, mat('steel'));
  blade.castShadow = true; blade.receiveShadow = true;
  g.add(blade);
  const neck = new THREE.CatmullRomCurve3([V3(0, 0.0008, 0.004), V3(0, 0.004, -0.012), V3(0, 0.024, -0.04), V3(0, 0.034, -0.062)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(neck, 16, 0.003, 8, false), mat('steel')));
  add(g, new THREE.CylinderGeometry(0.0055, 0.0055, 0.012, 10), mat('steel'), 0, 0.035, -0.066).rotation.x = Math.PI / 2 - 0.12;
  const hl = 0.12;
  const handle = add(g, new THREE.CylinderGeometry(0.0105, 0.0115, hl, 16), mat('woodgrain'), 0, 0.035 + Math.sin(0.12) * (hl / 2 + 0.012), -0.072 - hl / 2);
  handle.rotation.x = Math.PI / 2 - 0.12;
  for (const k of [0.3, 0.7]) { const rv = add(g, new THREE.CylinderGeometry(0.0022, 0.0022, 0.0225, 8), mat('brass'), 0, 0.035 + Math.sin(0.12) * (hl * k + 0.012), -0.072 - hl * k); rv.rotation.z = Math.PI / 2; }
  g.userData.handle = { c: V3(0, 0.035 + Math.sin(0.12) * (hl * 0.55 + 0.012), -0.072 - hl * 0.55), axis: V3(0, -Math.sin(0.12), Math.cos(0.12)), up: V3(0, 1, 0), r: 0.011, kind: 'grip' };
  g.userData.bladeLen = Lb;
  return g;
}

/* ---------- the fish ---------- */

/* The game's own fish, laid on its side: flank to the ceiling, back away from the cook,
   head to the left. The body is centred on the pivot so it can be turned in place. Every
   material is cloned and given a cook tint, so a fish can steam pale, fry gold or braise
   dark without touching the game's shared materials. */
/* the look of a catch: from SPECIES, or for seafood not yet in SPECIES from its id */
function lookOf(c) {
  const sp = (c && SPECIES[c.id]) || null;
  return (sp && sp.look) || (c && SEAFOOD_IDS[c.id]) || (c && SEAFOOD_LOOKS[c.id] ? c.id : null) || 'crucian';
}
/* the animal each shellfish recipe is made of: a dish of prawns needs a prawn */
const SEAFOOD_FOR = { prawnBoil: 'shrimp', prawnFry: 'shrimp', prawnBraise: 'shrimp', prawnSear: 'shrimp', crabSteam: 'crab', squidGriddle: 'squid', squidWok: 'squid', scallopSteam: 'scallop', scallopSear: 'scallop' };
// a typical size for seafood that arrives without one (cm along the body; the crab across its shell)
const SEA_LEN = { shrimp: 17, crab: 16, squid: 30, scallop: 16 };
const SEA_KIND = { shrimp: 'prawn', crab: 'crab', squid: 'squid', scallop: 'scallop' };

let _cookPackKT = null;
function getCookPackKTextures() {
  if (_cookPackKT) return _cookPackKT;
  const mixVec = new THREE.Vector4(0, 0, 0, 0);
  const ready2 = new THREE.Vector2(0, 0);
  const makePlaceholder = (bytes, srgb) => {
    const dt = new THREE.DataTexture(new Uint8Array(bytes), 1, 1, THREE.RGBAFormat);
    dt.wrapS = dt.wrapT = THREE.RepeatWrapping;
    dt.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    dt.needsUpdate = true;
    dt.userData.shared = true;
    return dt;
  };
  const promoteLoadedTex = (srcTex, srgb) => {
    const img = srcTex && srcTex.image;
    if (!img || ((img.width || img.naturalWidth || 0) <= 1)) return srcTex;
    const hd = srcTex.clone();
    hd.source = new THREE.Source(img);
    hd.flipY = srcTex.flipY;
    hd.premultiplyAlpha = srcTex.premultiplyAlpha;
    hd.wrapS = hd.wrapT = THREE.RepeatWrapping;
    hd.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    hd.anisotropy = srcTex.anisotropy || 8;
    hd.userData = { shared: true };
    hd.needsUpdate = true;
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    const r = g && g.__fida && g.__fida.engine && g.__fida.engine.renderer;
    if (r) { try { r.initTexture(hd); } catch (_) { /* ignore */ } }
    return hd;
  };
  const phWhite = makePlaceholder([255, 255, 255, 255], true);
  const phNorm = makePlaceholder([128, 128, 255, 255], false);
  const out = {
    tSteamed: { value: phWhite },
    tBraised: { value: phWhite },
    tSeared: { value: phWhite },
    tBlisterN: { value: phNorm },
    tWhiteFlake: { value: phWhite },
    uMix: { value: mixVec },
    uReady2: { value: ready2 }
  };
  const bindSlot = (filename, srgb, slot, onReady) => {
    const rec = customTexRecord(filename, { srgb, clampEdge: false });
    const apply = () => {
      slot.value = promoteLoadedTex(rec.tex, srgb);
      onReady();
    };
    if (rec.loaded) apply();
    else if (!rec.failed) rec.clones.push(apply);
  };
  bindSlot(PACK_K_MAPS.cookSkinSteamed, true, out.tSteamed, () => { mixVec.x = 1; });
  bindSlot(PACK_K_MAPS.cookSkinBraised, true, out.tBraised, () => { mixVec.y = 1; });
  bindSlot(PACK_K_MAPS.cookSkinPanseared, true, out.tSeared, () => { mixVec.z = 1; });
  bindSlot(PACK_K_MAPS.cookCrossSectionWhite, true, out.tWhiteFlake, () => { ready2.x = 1; });
  const blisterCheck = customNormalTex(PACK_K_MAPS.cookSkinGrilledNormal, { repeat: [1, 1], clampEdge: false });
  if (!blisterCheck.userData.fallbackNormal) {
    bindSlot(PACK_K_MAPS.cookSkinGrilledNormal, false, out.tBlisterN, () => { mixVec.w = 1; });
  }
  _cookPackKT = out;
  return _cookPackKT;
}

function gauss01(u, c, w) {
  const d = (u - c) / Math.max(1e-4, w);
  return Math.exp(-d * d);
}

function sculptCookFishGeometry(f, tune) {
  if (!f || !f.group || !tune) return;
  let bodyMesh = null;
  f.group.traverse((o) => {
    if (o.isMesh && !o.material.transparent && (!bodyMesh || o.geometry.attributes.position.count > bodyMesh.geometry.attributes.position.count)) bodyMesh = o;
  });
  if (!bodyMesh || !bodyMesh.geometry || !bodyMesh.geometry.attributes.position) return;
  const bp = bodyMesh.geometry.attributes.position;
  let z0 = 1e9, z1 = -1e9, xMax = 1e-4, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < bp.count; i++) {
    const x = Math.abs(bp.getX(i)), y = bp.getY(i), z = bp.getZ(i);
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    if (x > xMax) xMax = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const span = Math.max(1e-4, z1 - z0);
  const yCtr = (y0 + y1) * 0.5;
  const hRef = Math.max(1e-4, (y1 - y0) * 0.5);
  const pedA = tune.pedSpan ? tune.pedSpan[0] : 0.0;
  const pedB = tune.pedSpan ? tune.pedSpan[1] : 0.30;
  const sculptMesh = (o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position;
    const rig = o.geometry.attributes.aRig;
    const isFin = !!(o.material && o.material.transparent);
    let dirty = false;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const u = clamp((z - z0) / span, 0, 1);          // 0 tail -> 1 snout
      const shoulder = gauss01(u, 0.56, 0.22);
      const headK = smoothstep01(clamp((u - 0.76) / 0.20));
      const pedK = 1 - smoothstep01(clamp((u - pedA) / Math.max(1e-4, pedB - pedA)));
      const bodyY = lerp(lerp(tune.bodyY, tune.bodyYMid, shoulder), tune.bodyYHead, headK) * lerp(1, tune.pedY, pedK);
      const bodyX = lerp(lerp(tune.bodyX, tune.bodyXMid, shoulder), tune.bodyXHead, headK) * lerp(1, tune.pedX, pedK);
      if (!isFin) {
        x *= bodyX;
        y = yCtr + (y - yCtr) * bodyY;
        dirty = true;
        p.setXYZ(i, x, y, z);
        continue;
      }
      const part = rig ? rig.getX(i) : -1;
      const isCaudal = part > 0.5 && part < 1.5;
      if (!isCaudal) {
        p.setXYZ(i, x, y, z);
        continue;
      }
      const yN = Math.abs(y - yCtr) / Math.max(1e-4, hRef);
      const xN = Math.abs(x) / Math.max(1e-4, xMax);
      const edge = clamp(Math.max(yN, xN), 0, 1);
      const lobe = smoothstep01(clamp((yN - 0.10) / 0.78));
      const center = 1 - smoothstep01(clamp((yN - 0.02) / 0.26));
      const tailK = 1 - smoothstep01(clamp((u - 0.02) / 0.18));
      x *= 1 + tune.tailFanX * tailK * (0.32 + edge * 0.68);
      y = yCtr + (y - yCtr) * (1 + tune.tailFanY * tailK * lobe);
      z += span * tune.tailFork * tailK * center * (0.38 + 0.62 * edge);
      dirty = true;
      p.setXYZ(i, x, y, z);
    }
    if (dirty) {
      p.needsUpdate = true;
      o.geometry.computeVertexNormals();
      o.geometry.computeBoundingSphere();
      o.geometry.computeBoundingBox();
    }
  };
  f.group.traverse(sculptMesh);
}

function poseCookFish(F, poseK = 0, style = 'whole') {
  if (!F || !F.fish || typeof F.fish.animate !== 'function') return;
  const pose = wholeFishPose(F.c || F.look || 'crucian', style);
  const k = clamp(poseK, 0, 1);
  try { F.fish.animate(0.35 + k * 0.18, { speed: 0, struggle: 0, bend: pose.bend * k, lift: pose.lift * k }); } catch (_) { /* static pose fallback */ }
}

const _cookFishSculptCache = new Map();

function makeFish(c, { lookOverride = null } = {}) {
  const sp = (c && SPECIES[c.id]) || null;
  const look = lookOverride || lookOf(c);
  const sea = !!SEAFOOD_LOOKS[look];
  const cm = c && c.lengthCm ? c.lengthCm : (sea ? SEA_LEN[look] : (sp ? (sp.len[0] + sp.len[1]) / 2 : 28));
  const len = clamp(cm / 100, 0.06, 1.4);
  const ROLL = sea ? 0 : 0.2;
  const tune = cookFishTuning(sp || look);
  const sculptKey = `${look}|${(sp && c && c.id) || look}|${sea ? 1 : 0}`;
  const cachedSculpt = !sea ? _cookFishSculptCache.get(sculptKey) : null;

  let f;
  if (cachedSculpt) {
    try { f = buildFish(look, { cloneGeo: false }); } catch (e) { f = buildFish('crucian', { cloneGeo: false }); }
    let mIdx = 0;
    f.group.traverse((o) => {
      if (o.isMesh && cachedSculpt.geos[mIdx]) {
        o.geometry = cachedSculpt.geos[mIdx].clone();
        o.geometry.userData = { ...(o.geometry.userData || {}), shared: false };
        o.userData.folded = true;
        mIdx++;
      }
    });
  } else {
    try { f = buildFish(look, { cloneGeo: true }); } catch (e) { f = buildFish('crucian', { cloneGeo: true }); }
  }
  f.U.uAmp.value = 0; f.U.uBend.value = 0; f.U.uCurl.value = 0; f.U.uLift.value = 0;
  /* Shellfish are small rigs: pose them once, at rest, and leave them. A scallop lies on the
     board the way it was opened — on its lower valve, both valves turned with it; the game's own
     rest pose claps them shut about the hinge, which on a plate opens the shell to the ceiling. */
  if (sea && f.animate) { try { f.animate(0, { speed: 0, struggle: 0 }); } catch (_) { /* a still pose is fine */ } }
  if (sea && look === 'scallop') { try { f.animate(-0.25, { speed: 0, struggle: 0 }); } catch (_) { /* closed is fine */ } }
  // the body: the largest opaque mesh
  let bodyMesh = null;
  f.group.traverse((o) => { if (o.isMesh && !o.material.transparent && (!bodyMesh || o.geometry.attributes.position.count > bodyMesh.geometry.attributes.position.count)) bodyMesh = o; });
  let prof;
  if (cachedSculpt) {
    prof = cachedSculpt.prof;
  } else {
    prof = sea ? { yc: new Array(16).fill(0), z0: -1, z1: 1, wmax: 0.1 } : layFinsFlat(f.group, bodyMesh, ROLL);
    sculptCookFishGeometry(f, tune);
  }
  if (sea) f.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(0, 0, 1), V3(0, 1, 0), V3(-1, 0, 0)));
  else f.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(0, 1, 0), V3(0, 0, -1), V3(-1, 0, 0)))
    .premultiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), ROLL));
  f.group.scale.setScalar(len);
  f.group.updateMatrixWorld(true);
  const pivot = new THREE.Group();
  pivot.add(f.group);
  const tunedBox = new THREE.Box3().setFromObject(bodyMesh || f.group);
  const tunedCtr = tunedBox.getCenter(V3());
  f.group.position.sub(tunedCtr);
  f.group.updateMatrixWorld(true);
  let h = tunedBox.max.y - tunedBox.min.y, w = tunedBox.max.z - tunedBox.min.z;
  const PK = getCookPackKTextures();
  const CU = {
    k: { value: 0 }, col: { value: new THREE.Color(1, 1, 1) }, crust: { value: 0 }, carve: { value: 0 },
    braise: { value: 0 }, steam: { value: 0 }, fried: { value: 0 }, sear: { value: 0 }, wet: { value: 1 },
    heroOil: { value: 0 }, heroSweep: { value: 0.1 },
    yc: { value: prof.yc }, zr: { value: new THREE.Vector2(prof.z0, prof.z1) }, wmax: { value: prof.wmax }, packK: PK
  };
  const mats = [];
  f.group.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    const slot = o.userData && o.userData.slot;
    const taggedEye = slot === 'eye' || slot === 'ball' || slot === 'iris';
    const m = o.material.clone();
    // 40 cm from a warm practical, the game's full wet-gloss stack blows to white
    if (m.clearcoat !== undefined) {
      m.clearcoat = Math.min(m.clearcoat, 0.9);
      m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.1);
    }
    m.envMapIntensity = 1.0;
    const cornea = !taggedEye && (slot === 'cornea' || !!(o.material.userData && o.material.userData.isCornea) || m.blending === THREE.AdditiveBlending);
    if (cornea) {
      // The game fish uses an additive highlight shell; in the cook pass that blooms into a
      // detached white orb, so treat it as a faint normal-blended cornea cap instead.
      m.blending = THREE.NormalBlending;
      m.transparent = true;
      m.depthWrite = false;
      m.opacity = Math.min(m.opacity ?? 1, 0.16);
      if (m.color) m.color.setRGB(0.92, 0.90, 0.86);
      if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.12);
      if (m.clearcoat !== undefined) m.clearcoat = Math.max(m.clearcoat, 0.18);
      if (m.clearcoatRoughness !== undefined) m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.18);
      m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.42);
    }
    // keep the game's own bend shader (clone() drops it), then add the cook tint
    const swim = o.material.onBeforeCompile;
    const fin = !!m.transparent && !cornea && !taggedEye;
    if (fin) {
      applyOptionalCustomStem(m, 'map', 'cook_fin_caudal_crispy_amber_uv', {
        repeat: [1, 1],
        srgb: true,
        onApply: (mt) => { if (mt.color) mt.color.setHex(0xffffff); }
      });
      m.normalMap = customNormalTex(PACK_K_MAPS.cookFinCrispyNormal, { repeat: [1, 1], clampEdge: true });
      m.normalScale = new THREE.Vector2(0.26, 0.26);
      m.alphaTest = Math.max(m.alphaTest || 0, 0.08);
      m.depthWrite = false;
    }
    const isBody = o === bodyMesh && !sea;
    // the eye: the dark ball and the painted iris; cooked, a fish's eye turns opaque white
    const eye = taggedEye || (slot == null && !cornea && !fin && !isBody &&
      ((m.color && m.color.getHex() === 0x0a0c0b) || (m.map && m.map.image && m.map.image.width <= 256 && !m.transmission)));
    m.onBeforeCompile = (sh, r) => {
      if (swim) swim(sh, r);
      sh.uniforms.uCook = CU.k; sh.uniforms.uCookCol = CU.col; sh.uniforms.uCrust = CU.crust; sh.uniforms.uBraise = CU.braise; sh.uniforms.uSteam = CU.steam; sh.uniforms.uFried = CU.fried; sh.uniforms.uSear = CU.sear; sh.uniforms.uCookWet = CU.wet; sh.uniforms.uHeroOil = CU.heroOil; sh.uniforms.uHeroSweep = CU.heroSweep;
      sh.uniforms.tCookSteamed = PK.tSteamed; sh.uniforms.tCookBraised = PK.tBraised; sh.uniforms.tCookSeared = PK.tSeared; sh.uniforms.tCookBlisterN = PK.tBlisterN; sh.uniforms.uCookMapsMix = PK.uMix;
      if (isBody) {
        /* the carcass: once the upper fillet is taken, the flank is cut down to the frame —
           the spine, the ribs fanning to the belly, a film of pink flesh left on the bone */
        sh.uniforms.uCarve = CU.carve; sh.uniforms.uYc = CU.yc; sh.uniforms.uZr = CU.zr; sh.uniforms.uWmax = CU.wmax;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uCarve, uYc[16], uWmax; uniform vec2 uZr; varying vec3 vFish; varying float vCut;
            float ycAt(float z){ float u = clamp((z - uZr.x) / (uZr.y - uZr.x), 0.0, 1.0) * 15.0; int i = int(min(14.0, floor(u)));
              float a = uYc[0], b = uYc[1];
              for (int k = 0; k < 15; k++) { if (k == i) { a = uYc[k]; b = uYc[k + 1]; } }
              return mix(a, b, fract(u)); }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vFish = position; vCut = 0.0;
            {
              float zA = mix(uZr.x, uZr.y, 0.16), zB = mix(uZr.x, uZr.y, 0.76);
              float inZ = smoothstep(zA - 0.02, zA + 0.02, position.z) * (1.0 - smoothstep(zB - 0.02, zB + 0.02, position.z));
              float up = smoothstep(0.004, 0.02, position.x);
              vCut = inZ * up * uCarve;
              // down to a thin frame, a ridge along the spine
              float yc = ycAt(position.z);
              float spine = exp(-pow((position.y - yc) / 0.018, 2.0)) * 0.012;
              transformed.x = mix(transformed.x, 0.006 + spine + transformed.x * 0.08, vCut);
            }`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec3 vFish; varying float vCut; uniform float uCarve, uYc[16]; uniform vec2 uZr;
            float ycAtF(float z){ float u = clamp((z - uZr.x) / (uZr.y - uZr.x), 0.0, 1.0) * 15.0; int i = int(min(14.0, floor(u)));
              float a = uYc[0], b = uYc[1];
              for (int k = 0; k < 15; k++) { if (k == i) { a = uYc[k]; b = uYc[k + 1]; } }
              return mix(a, b, fract(u)); }`);
      }
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
        uniform float uCook, uCrust, uBraise, uSteam, uFried, uSear, uCookWet, uHeroOil, uHeroSweep; uniform vec3 uCookCol;
        uniform sampler2D tCookSteamed, tCookBraised, tCookSeared, tCookBlisterN;
        uniform vec4 uCookMapsMix;
        float ckBrH = 0.0, ckBrRough = 0.0, ckCrH = 0.0, ckCrRough = 0.7, ckCrSpot = 0.0;
        float ckH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ckN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(ckH(i), ckH(i + vec2(1.0, 0.0)), f.x), mix(ckH(i + vec2(0.0, 1.0)), ckH(i + vec2(1.0, 1.0)), f.x), f.y); }
        /* the skin's own uv where there is a map; a bare material has none, so the noise
           reads a fixed point there instead of an undeclared varying */
        #ifdef USE_MAP
        #define CKUV vMapUv
        #else
        #define CKUV vec2(0.0)
        #endif`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 c = uCookCol * (0.56 + 0.56 * sqrt(max(0.02, l)));
          #ifdef USE_MAP
            float n = ckN(CKUV * vec2(60.0, 30.0)) * 0.6 + ckN(CKUV * vec2(180.0, 90.0)) * 0.4;
            c *= 0.84 + 0.32 * n;
          #endif
          ${eye ? 'c = mix(vec3(0.92, 0.90, 0.85), c, 0.20) * (0.92 + 0.08 * l);' : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, c, ${cornea ? 'min(0.22, uCook * 0.10 + uSteam * 0.14 + uCrust * 0.08 + uFried * 0.06)' : eye ? 'max(uCook, uSteam)' : 'uCook'});
          ${fin ? `
          /* A fin laid on the flank is a delicate translucent collagen membrane with fine rays:
             keep warm pearl-amber translucency so it never turns into a dark grey rag. */
          {
            float fl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32 + 0.58 * sqrt(max(0.02, fl))) * vec3(0.94, 0.86, 0.76), 0.42);
            diffuseColor.a *= 0.68;
          }
          ` : ''}
          ${!eye ? `
          /* RAW, WET: fresh silver-pearl mucus sheen over scale relief */
          if (uCookWet > 0.001) {
            vec2 q = CKUV * vec2(150.0, 260.0);
            float sc = ckN(q) * 0.6 + ckN(q * 2.3 + 5.1) * 0.4;
            float fine = ckN(CKUV * vec2(700.0, 1400.0));
            vec3 wet = diffuseColor.rgb * (0.94 + 0.18 * sc);
            wet = mix(wet, wet * vec3(0.92, 0.99, 0.98), 0.25);
            wet += vec3(0.015, 0.02, 0.019) * fine;
            diffuseColor.rgb = mix(diffuseColor.rgb, wet, uCookWet);
          }
          if (uHeroOil > 0.001) {
            float band = smoothstep(uHeroSweep - 0.18, uHeroSweep - 0.03, CKUV.x) * (1.0 - smoothstep(uHeroSweep + 0.03, uHeroSweep + 0.24, CKUV.x));
            float gl = band * uHeroOil;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 1.04, 0.95) + vec3(0.055, 0.028, 0.006), gl * ${fin ? '0.20' : '0.36'});
            ckBrH += gl * 0.10;
          }
          ` : ''}
          ${!eye ? `
          /* STEAMED: physically calibrated linear-sRGB pearl-ivory collagen glow (0.34..0.52 linear,
             NEVER 0.97 blown-out white!) preserving 45% of the fish's natural dorsal markings,
             gill cover & scale diamonds under glistening hot-oil & Cantonese soy clearcoat */
          if (uSteam > 0.001) {
            float lm = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float myo = 0.5 + 0.5 * sin(CKUV.x * 92.0 + sin(CKUV.y * 16.0) * 2.1);
            float scS = ckN(CKUV * vec2(145.0, 250.0));
            // Warm creamy-ivory & golden-jade cooked-collagen tone (never cold grey!)
            vec3 ivoryCollagen = mix(vec3(0.42, 0.31, 0.19), vec3(0.66, 0.53, 0.35), 0.50 + 0.50 * myo);
            ivoryCollagen *= 0.88 + 0.26 * scS;
            vec3 speciesTone = mix(vec3(lm) * vec3(1.06, 0.98, 0.84), diffuseColor.rgb, 0.52);
            vec3 steamed = mix(speciesTone * (0.90 + 0.24 * scS) + vec3(0.065, 0.046, 0.022), ivoryCollagen, 0.52);
            steamed += vec3(0.048, 0.026, 0.006) * (0.5 + 0.5 * scS);
            #ifdef USE_MAP
            if (uCookMapsMix.x > 0.5) {
              vec3 stTex = texture2D(tCookSteamed, CKUV * vec2(2.6, 1.8)).rgb;
              steamed = mix(steamed, mix(speciesTone, stTex * 1.04, 0.76), 0.72 * uCookMapsMix.x);
            }
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, steamed, uSteam * (${fin ? '0.45' : '0.72'}));
            ckBrH += (scS - 0.5) * 0.22 * uSteam;
          }` : ''}
          ${!eye ? `
          /* FRIED: linear-sRGB Maillard golden-amber palette (honey-gold #E6A94A -> toasted
             amber-caramel #B86B23 -> warm chestnut-amber #6E3610, NEVER black!) + micro-blisters */
          if (uFried > 0.001) {
            #ifdef USE_MAP
            vec2 fq = vMapUv * vec2(1.0, 0.5);
            float n1 = ckN(fq * vec2(40.0, 30.0)), n2 = ckN(fq * vec2(140.0, 100.0)), n3 = ckN(fq * vec2(420.0, 320.0));
            float cr = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
            vec3 gold = vec3(0.79, 0.39, 0.068);
            vec3 amber = vec3(0.48, 0.148, 0.017);
            vec3 chestnut = vec3(0.155, 0.038, 0.005);
            vec3 fc = mix(gold, amber, smoothstep(0.28, 0.74, cr));
            fc = mix(fc, chestnut, smoothstep(0.75, 0.96, cr) * 0.38);
            fc *= 0.92 + 0.18 * n3;
            // Delicate crisp micro-blistering: puffed golden vesicles glistening with hot oil
            float bl = smoothstep(0.58, 0.78, ckN(fq * vec2(96.0, 74.0) + 2.1));
            fc = mix(fc, vec3(0.90, 0.50, 0.11), bl * 0.52);
            if (uCookMapsMix.z > 0.5) {
              vec3 frTex = texture2D(tCookSeared, fq * vec2(2.8, 3.6)).rgb;
              fc = mix(fc, frTex * 1.06, 0.68 * uCookMapsMix.z);
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, fc, uFried);
            ckCrH += ((cr - 0.5) * 0.75 + bl * 0.65) * uFried;
            ckCrRough = mix(0.28, 0.14, bl);
            ckCrSpot = 0.70 + 0.30 * bl;
            #endif
          }` : ''}
          ${!eye ? `
          /* SEARED SKIN: crisped golden-amber diamond scales in hot pan oil (NEVER black!) */
          if (uSear > 0.001) {
            #ifdef USE_MAP
            vec2 sq = CKUV * vec2(150.0, 260.0);
            float sc2 = ckN(sq);
            float gap = smoothstep(0.40, 0.52, abs(ckN(sq * 0.8 + 3.3) - 0.5));
            vec3 sg = vec3(0.79, 0.39, 0.068);
            vec3 sm = vec3(0.48, 0.148, 0.017);
            vec3 sd = vec3(0.155, 0.038, 0.005);
            vec3 sk = mix(sg, sm, gap * 0.62 + (1.0 - sc2) * 0.28);
            sk = mix(sk, sd, gap * 0.24);
            float blS = smoothstep(0.62, 0.82, ckN(CKUV * vec2(90.0, 72.0) + 1.4));
            sk = mix(sk, vec3(0.90, 0.51, 0.11), blS * 0.45);
            if (uCookMapsMix.z > 0.5) {
              vec3 srTex = texture2D(tCookSeared, CKUV * vec2(2.8, 1.8)).rgb;
              sk = mix(sk, srTex * 1.05, 0.72 * uCookMapsMix.z);
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, sk, uSear);
            ckCrH += ((sc2 - 0.5) * 0.45 + blS * 0.5) * uSear;
            ckCrRough = mix(0.24, 0.13, max(sc2, blS));
            ckCrSpot = 0.75 + 0.25 * blS;
            #endif
          }` : ''}
          #ifdef USE_MAP
          if (uCrust > 0.001 && ${eye ? 'false' : 'true'}) {
            /* Appetizing Maillard golden-amber crust: luminous honey-gold crowns (#E6A94A),
               rich toasted amber-caramel (#B86B23), warm chestnut-amber hollows (#6E3610 — NEVER black!) */
            vec2 cq = vMapUv * vec2(1.0, 0.5);
            float n1 = ckN(cq * vec2(34.0, 26.0)), n2 = ckN(cq * vec2(120.0, 90.0)), n3 = ckN(cq * vec2(380.0, 290.0));
            float crag = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
            vec3 goldC = vec3(0.79, 0.39, 0.068), amberC = vec3(0.48, 0.148, 0.017), chestnutC = vec3(0.155, 0.038, 0.005);
            vec3 cc = mix(goldC, amberC, smoothstep(0.24, 0.78, n1 * 0.6 + n2 * 0.4));
            ${fin ? `
            // Crisp translucent golden-amber fins with toasted caramel-chestnut tips (never burnt black!)
            cc = mix(goldC, amberC, 0.42 + 0.30 * n2);
            cc = mix(cc, chestnutC, smoothstep(0.62, 0.96, vMapUv.y) * 0.36);` : `
            float ridge = (1.0 - smoothstep(0.0, 0.1, abs(vMapUv.y - 0.5))) * smoothstep(0.25, 0.55, n1);
            float tailEnd = (1.0 - smoothstep(0.08, 0.26, vMapUv.x)) * 0.35;
            cc = mix(cc, chestnutC, clamp(smoothstep(0.76, 0.96, crag) * 0.34 + ridge * 0.16 + tailEnd * 0.22, 0.0, 0.44));`}
            float bl = smoothstep(0.56, 0.76, n2);
            cc = mix(cc, vec3(0.90, 0.50, 0.11), bl * 0.46);
            cc *= 0.92 + 0.18 * n3;
            // Warm paprika / chili-gold spice specks
            cc = mix(cc, vec3(0.54, 0.13, 0.018), smoothstep(0.72, 0.88, ckN(cq * vec2(60.0, 48.0) + 3.7)) * 0.26);
            if (uCookMapsMix.z > 0.5) {
              vec3 crTex = texture2D(tCookSeared, cq * vec2(2.6, 3.4)).rgb;
              cc = mix(cc, crTex * 1.05, (${fin ? '0.45' : '0.66'}) * uCookMapsMix.z);
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, cc, uCrust);
            ckCrH = ((crag - 0.5) * 0.85 + bl * 0.58) * uCrust;
            ckCrSpot = 0.72 + 0.28 * bl;
            ckCrRough = mix(0.28, 0.14, bl);
          }
          #endif
          #ifdef USE_MAP
          if (uBraise > 0.001 && ${eye ? 'false' : 'true'}) {
            /* Authentic Jiangnan caramelized rock-sugar soy reduction (浓油赤酱 · 红亮琥珀挂汁):
               deep dark ruby-mahogany & warm chestnut-amber base so mirror-sharp clearcoat specular
               highlights gleam like wet glass over subtle diamond fish-scale relief — ZERO skin tears! */
            vec2 bq = vMapUv * vec2(1.0, 0.5);
            float ln = ckN(bq * vec2(22.0, 16.0)) * 0.62 + ckN(bq * vec2(64.0, 46.0)) * 0.38;
            float scBr = ckN(CKUV * vec2(150.0, 260.0));
            vec3 deepMahog = vec3(0.048, 0.007, 0.0015);
            vec3 rubyAmber = vec3(0.185, 0.028, 0.0045);
            vec3 goldenBelly = vec3(0.36, 0.082, 0.012);
            vec3 lac = mix(deepMahog, rubyAmber, smoothstep(0.18, 0.78, ln));
            float bellyGlow = smoothstep(0.15, 0.78, sqrt(max(0.03, l)));
            lac = mix(lac, goldenBelly, bellyGlow * 0.38 + (scBr - 0.5) * 0.18);
            lac *= 0.85 + 0.34 * scBr;
            if (uCookMapsMix.y > 0.5) {
              vec3 brTex = texture2D(tCookBraised, bq * vec2(2.4, 3.2)).rgb;
              lac = mix(lac, brTex * 0.68, (${fin ? '0.52' : '0.72'}) * uCookMapsMix.y);
            }
            vec3 base = mix(diffuseColor.rgb, lac, uBraise * (${fin ? '0.82' : '0.92'}));
            diffuseColor.rgb = base;
            ckBrH = (scBr - 0.5) * 0.32 * uBraise;
            ckBrRough = mix(0.15, 0.09, smoothstep(0.25, 0.75, ln));
          }
          #endif
          ${isBody ? `
          if (vCut > 0.02) {
            float yc = ycAtF(vFish.z);
            float dy = vFish.y - yc;
            // flesh left on the frame: pink, wetter toward the spine, with the myomere lines
            vec3 fl = vec3(0.68, 0.36, 0.32) * (0.88 + 0.24 * ckN(vFish.zy * 220.0));
            float sept = smoothstep(0.82, 0.97, abs(sin((vFish.z + abs(dy) * 1.4) * 160.0)));
            fl = mix(fl, vec3(0.92, 0.82, 0.78), sept * 0.55);
            // ribs: thin pale bones fanning back and down from the spine to the belly
            float rib = smoothstep(0.86, 0.98, abs(sin((vFish.z - dy * 0.7) * 190.0))) * step(dy, -0.006);
            fl = mix(fl, vec3(0.94, 0.90, 0.84), rib * 0.85 * smoothstep(-0.09, -0.02, dy));
            // pin bones above the spine
            float pin = smoothstep(0.9, 0.99, abs(sin((vFish.z + dy * 0.4) * 190.0))) * step(0.006, dy) * smoothstep(0.06, 0.01, dy);
            fl = mix(fl, vec3(0.92, 0.88, 0.82), pin * 0.6);
            // the spine itself: a pale knuckled rod
            float sp = exp(-pow(dy / 0.006, 2.0));
            float knuckle = 0.84 + 0.16 * sin(vFish.z * 420.0);
            fl = mix(fl, vec3(0.95, 0.91, 0.85) * knuckle, sp);
            // subtle vessel line under the spine
            fl = mix(fl, vec3(0.42, 0.12, 0.11), exp(-pow((dy + 0.009) / 0.003, 2.0)) * 0.65);
            diffuseColor.rgb = mix(diffuseColor.rgb, fl, smoothstep(0.02, 0.6, vCut));
          }` : ''}
        }`);
      if (isBody) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.24, smoothstep(0.02, 0.6, vCut));`);
      }
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (uBraise + uCrust + uFried + uSear + uSteam > 0.001) {
            vec3 sp = -vViewPosition;
            vec3 sx = dFdx(sp), sy = dFdy(sp);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            float hh = ckBrH * 0.0015 + (ckCrH * (uCrust + uFried + uSear)) * 0.0020;
            vec2 dh = vec2(dFdx(hh), dFdy(hh));
            normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
            #ifdef USE_MAP
            if ((uCrust + uFried + uSear) > 0.001 && uCookMapsMix.w > 0.5) {
              vec2 uvBl = CKUV * vec2(3.2, 2.2);
              vec2 duv1 = dFdx(uvBl), duv2 = dFdy(uvBl);
              vec3 tBl = r1 * duv1.x + r2 * duv2.x;
              vec3 bBl = r1 * duv1.y + r2 * duv2.y;
              float dBl = max(dot(tBl, tBl), dot(bBl, bBl));
              if (dBl > 1e-10) {
                vec3 blN = texture2D(tCookBlisterN, uvBl).xyz * 2.0 - 1.0;
                float kBl = clamp(uCrust + uFried + uSear, 0.0, 1.0) * 0.55 * inversesqrt(dBl);
                normal = normalize(normal + (tBl * blN.x + bBl * blN.y) * kBl);
              }
            }
            #endif
          }`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          if (uBraise > 0.001) {
            material.roughness = mix(material.roughness, 0.16, uBraise * 0.95);
            #ifdef USE_CLEARCOAT
              material.clearcoat = mix(material.clearcoat, 0.96, uBraise);
              material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.05, uBraise);
            #endif
          }
          if (uCrust + uFried + uSear > 0.001) {
            float ck = clamp(uCrust + uFried + uSear, 0.0, 1.0);
            material.roughness = mix(material.roughness, ckCrRough, ck);
            #ifdef USE_CLEARCOAT
              // Glistening hot-oil sheen across crisp Maillard golden-amber blisters!
              material.clearcoat = mix(material.clearcoat, 0.78, ck);
              material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.12, ck);
            #endif
          }
          if (uSteam > 0.001) {
            // Moist pearlescent cooked-collagen skin & Cantonese hot-oil soy sheen
            material.roughness = mix(material.roughness, 0.20, uSteam);
            #ifdef USE_CLEARCOAT
              material.clearcoat = mix(material.clearcoat, 0.88, uSteam);
              material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.07, uSteam);
            #endif
          }
          if (uCookWet > 0.001) {
            material.roughness = mix(material.roughness, 0.16, uCookWet * 0.55);
            #ifdef USE_CLEARCOAT
              material.clearcoat = mix(material.clearcoat, 1.0, uCookWet * 0.5);
            #endif
          }
          if (uHeroOil > 0.001) {
            material.roughness = mix(material.roughness, 0.09, uHeroOil * 0.72);
            #ifdef USE_CLEARCOAT
              material.clearcoat = mix(material.clearcoat, 1.0, uHeroOil * 0.90);
              material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.035, uHeroOil * 0.90);
            #endif
          }`);
    };
    m.customProgramCacheKey = () => (cornea ? 'cook-cornea4' : fin ? 'cook-fin8' : isBody ? 'cook-body8' : eye ? 'cook-eye8' : 'cook-fish8');
    m.userData.base = { cc: m.clearcoat || 0, ccr: m.clearcoatRoughness || 0, r: m.roughness, ir: m.iridescence || 0, op: m.opacity ?? 1, col: m.color ? m.color.clone() : null };
    // fins are marked so the cook tint can keep their membrane matte and dull while the skin glistens
    if (fin) m.userData.fin = true;
    if (cornea) m.userData.cornea = true;
    o.material = m;
    o.castShadow = true; o.receiveShadow = true;
    mats.push(m);
  });
  const F = { fish: f, pivot, len, h, w, look, tune, CU, mats, body: bodyMesh, sea, kind: sea ? SEA_KIND[look] : 'fish', c };
  buildTopGrid(F);
  // a dead fish's fins are laid down on whatever it lies on; done once, on the geometry
  if (!sea && !cachedSculpt) {
    foldFins(F);
    if (_cookFishSculptCache.size < 20) {
      const geos = [];
      f.group.traverse((o) => { if (o.isMesh && o.geometry) geos.push(o.geometry.clone()); });
      _cookFishSculptCache.set(sculptKey, { geos, prof });
    }
  }
  return F;
}

/* A dead fish lying on its side does not hold its fins up. In the fish's own frame (+x is
   the flank that faces up once it is laid down): the median fins and the tail fall from the
   body's outline onto the board, the upper paired fins lie flat against the flank, the lower
   ones press under it. Done once on the geometry, so nothing is squashed in a shader. Returns
   the body profile (centre line of the spine per z) for the carcass shader. */
function layFinsFlat(group, body, roll = 0) {
  const NB = 64;
  const bp = body.geometry.attributes.position;
  let z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < bp.count; i++) { const z = bp.getZ(i); if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const top = new Float32Array(NB).fill(-1e9), bot = new Float32Array(NB).fill(1e9), wid = new Float32Array(NB).fill(0);
  const bin = (z) => clamp(Math.floor((z - z0) / (z1 - z0) * NB), 0, NB - 1);
  for (let i = 0; i < bp.count; i++) {
    const b = bin(bp.getZ(i)), y = bp.getY(i), x = Math.abs(bp.getX(i));
    if (y > top[b]) top[b] = y; if (y < bot[b]) bot[b] = y; if (x > wid[b]) wid[b] = x;
  }
  // fill empty bins from their neighbours
  for (let k = 1; k < NB; k++) if (top[k] < -1e8) { top[k] = top[k - 1]; bot[k] = bot[k - 1]; wid[k] = wid[k - 1]; }
  for (let k = NB - 2; k >= 0; k--) if (top[k] < -1e8) { top[k] = top[k + 1]; bot[k] = bot[k + 1]; wid[k] = wid[k + 1]; }
  let wmax = 0; for (let k = 0; k < NB; k++) wmax = Math.max(wmax, wid[k]);
  const at = (arr, z) => { const u = clamp((z - z0) / (z1 - z0) * NB - 0.5, 0, NB - 1); const i = Math.floor(u), j = Math.min(NB - 1, i + 1); return lerp(arr[i], arr[j], u - i); };
  /* height above the board in the fish frame, rolled: up = x·cos(roll) + y·sin(roll) (the back
     rises). The board is the body's lowest point; fins lie on it, a hair above. */
  const cr = Math.cos(roll), sr = Math.sin(roll);
  let low = 1e9;
  for (let i = 0; i < bp.count; i++) low = Math.min(low, -Math.abs(bp.getX(i)) * cr + bp.getY(i) * sr);
  const boardX = (y) => (low + 0.0035 - y * sr) / cr;
  const v = V3();
  /* A fin lying on a plate is a membrane a millimetre thick pressed flat: it does not grow a
     skirt round the body. Inside the outline a paired fin lies on the skin; outside it, the
     median and caudal fins fall over the edge of the flank to the surface, no further than a
     real fin's height, and the membrane between their rays gathers in rather than staying as
     wide as the fin was in the water. */
  const FINREACH = 0.028;
  for (const o of group.children) {
    if (!o.isMesh || o === body) continue;
    const isFin = !!o.material.transparent;
    const p = o.geometry.attributes.position;
    const rig = o.geometry.attributes.aRig;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const zc = clamp(v.z, z0, z1);
      const T = at(top, zc), B = at(bot, zc), W = at(wid, zc);
      const eTop = v.y - T, eBot = B - v.y, eZ = z0 - v.z;
      const e = Math.max(eTop, eBot, eZ);
      const part = rig ? rig.getX(i) : -1;
      const isCaudal = isFin && part > 0.5 && part < 1.5;
      if (e > 0.002) {
        // outside the outline: fall to the board, the membrane shortening as it bends down
        const s = smoothstep01(clamp(e / 0.05));
        /* how far past the outline this vertex may reach: a third of it, and never more than
           a fin stands proud in life — a 45 cm bass's dorsal is 25 mm, its caudal 45 mm */
        const reach = Math.min(e, (isCaudal ? FINREACH * 1.45 : FINREACH) + e * (isCaudal ? 0.28 : 0.18));
        const nx = lerp(v.x, boardX(v.y) + Math.min(isCaudal ? 0.006 : 0.004, Math.abs(v.x) * (isCaudal ? 0.22 : 0.15)), s);
        const dx = Math.abs(nx - v.x);
        const k = Math.sqrt(Math.max(e * e - dx * dx * 0.6, 0.36 * e * e)) / e;
        if (eZ >= eTop && eZ >= eBot) v.z = z0 - reach * k * (isCaudal ? 1.15 : 1.0);
        else if (eTop >= eBot) v.y = T + reach * k;
        else v.y = B - reach * k;
        v.x = nx;
      } else if (isFin && Math.abs(v.x) > 0.25 * W) {
        // a paired fin over the flank: pressed flat onto the skin, a hair proud of it
        const yc = (T + B) / 2, hh = Math.max(1e-4, (T - B) / 2);
        const sx = W * Math.sqrt(Math.max(0, 1 - Math.pow((v.y - yc) / hh, 2)));
        v.x = Math.sign(v.x) * (sx + (isCaudal ? 0.0020 : 0.0012));
      }
      if (isCaudal) {
        const yc = (T + B) / 2, hh = Math.max(0.004, (T - B) * 0.5 + 0.004);
        const yN = Math.abs(v.y - yc) / hh;
        const lobe = smoothstep01(clamp((yN - 0.08) / 0.84));
        const notch = 1 - smoothstep01(clamp((yN - 0.02) / 0.26));
        v.y = yc + (v.y - yc) * (1 + 0.10 * lobe);
        if (v.z < z0 + 0.002) v.z += notch * 0.0058;
      }
      p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true;
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
  }
  const yc = [];
  for (let k = 0; k < 16; k++) { const z = lerp(z0, z1, k / 15); yc.push((at(top, z) + at(bot, z)) / 2); }
  /* Nothing of a fish lying on a board goes below the board. A fin built for water hangs under
     the belly (a pelvic, an anal), and no amount of laying-out along the outline catches that:
     clamp every fin vertex up onto the resting plane, along the up direction. */
  for (const o of group.children) {    if (!o.isMesh || o === body || !o.material.transparent) continue;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const h = -Math.abs(x) * cr + y * sr;
      const d = low + 0.0008 - h;
      if (d > 0) {
        // the plane's normal, (x,y) part: (-sign(x)·cr, sr)
        const nx = -Math.sign(x || 1) * cr, ny = sr, nl = Math.hypot(nx, ny) || 1;
        p.setXYZ(i, x + nx / nl * d, y + ny / nl * d, z);
      }
    }
    p.needsUpdate = true;
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
  }
  return { yc, z0, z1, wmax, low };
}

/* A raycast that survives a model with a degenerate triangle (three r160 throws on one when it
   interpolates the normal): each mesh on its own, a failing one skipped. */
function safeHits(ray, meshes) {
  const out = [];
  for (const m of meshes) { try { ray.intersectObject(m, false, out); } catch (_) { /* a sliver of a face: not a surface */ } }
  return out.sort((a, b) => a.distance - b.distance);
}

/* The fish's upper surface as a height grid in the pivot's frame, rasterized in a single
   triangle pass (<1ms instead of 3,358 brute-force raycasts): hands rest on it, garnish lies on it. */
function rasterizeMeshesHeightGrid(pivot, meshes, NX, NZ, x0, x1, z0, z1) {
  const H = new Float32Array((NX + 1) * (NZ + 1)).fill(NaN);
  const HB = new Float32Array((NX + 1) * (NZ + 1)).fill(NaN);
  pivot.updateMatrixWorld(true);
  const inv = pivot.matrixWorld.clone().invert();
  const toPivot = new THREE.Matrix4();
  const spanX = Math.max(1e-6, x1 - x0), spanZ = Math.max(1e-6, z1 - z0);
  const invDx = NX / spanX, invDz = NZ / spanZ;
  const stepX = spanX / NX, stepZ = spanZ / NZ;

  for (const o of meshes) {
    const geo = o.geometry;
    const pos = geo && geo.attributes && geo.attributes.position;
    if (!pos || pos.count < 3) continue;
    toPivot.multiplyMatrices(inv, o.matrixWorld);
    const e = toPivot.elements;
    const e0 = e[0], e1 = e[1], e2 = e[2];
    const e4 = e[4], e5 = e[5], e6 = e[6];
    const e8 = e[8], e9 = e[9], e10 = e[10];
    const e12 = e[12], e13 = e[13], e14 = e[14];
    const nV = pos.count;
    const vx = new Float32Array(nV), vy = new Float32Array(nV), vz = new Float32Array(nV);
    for (let k = 0; k < nV; k++) {
      const px = pos.getX(k), py = pos.getY(k), pz = pos.getZ(k);
      vx[k] = e0 * px + e4 * py + e8 * pz + e12;
      vy[k] = e1 * px + e5 * py + e9 * pz + e13;
      vz[k] = e2 * px + e6 * py + e10 * pz + e14;
    }
    const idxAttr = geo.index;
    const triEnd = idxAttr ? idxAttr.count : nV;
    for (let t = 0; t + 2 < triEnd; t += 3) {
      const ia = idxAttr ? idxAttr.getX(t) : t;
      const ib = idxAttr ? idxAttr.getX(t + 1) : t + 1;
      const ic = idxAttr ? idxAttr.getX(t + 2) : t + 2;
      const ax = vx[ia], bx = vx[ib], cx = vx[ic];
      const minX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
      const maxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
      const iMin = Math.max(0, Math.ceil((minX - x0) * invDx - 1e-5));
      const iMax = Math.min(NX, Math.floor((maxX - x0) * invDx + 1e-5));
      if (iMin > iMax) continue;
      const az = vz[ia], bz = vz[ib], cz = vz[ic];
      const minZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
      const maxZ = az > bz ? (az > cz ? az : cz) : (bx > cx ? Math.max(az, bz, cz) : Math.max(az, bz, cz));
      const jMin = Math.max(0, Math.ceil((minZ - z0) * invDz - 1e-5));
      const jMax = Math.min(NZ, Math.floor((maxZ - z0) * invDz + 1e-5));
      if (jMin > jMax) continue;
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue;
      const invDet = 1 / det;
      const ay = vy[ia], by = vy[ib], cy = vy[ic];
      for (let j = jMin; j <= jMax; j++) {
        const dzc = (z0 + j * stepZ) - cz;
        const rowOff = j * (NX + 1);
        for (let i = iMin; i <= iMax; i++) {
          const dxc = (x0 + i * stepX) - cx;
          const w0 = ((bz - cz) * dxc + (cx - bx) * dzc) * invDet;
          if (w0 < -1e-4) continue;
          const w1 = ((cz - az) * dxc + (ax - cx) * dzc) * invDet;
          if (w1 < -1e-4) continue;
          const w2 = 1 - w0 - w1;
          if (w2 < -1e-4) continue;
          const gy = w0 * ay + w1 * by + w2 * cy;
          const cell = rowOff + i;
          if (!(gy <= H[cell])) H[cell] = gy;
          if (!(gy >= HB[cell])) HB[cell] = gy;
        }
      }
    }
  }
  return { H, HB };
}

function buildTopGrid(F) {
  const NX = 72, NZ = 22;
  const L = F.len, x0 = -0.62 * L, x1 = 0.62 * L, z0 = -F.w * 0.75, z1 = F.w * 0.75;
  const meshes = [];
  // only what is there: a part set aside (a valve in the bin) is hidden and is not the top
  F.pivot.traverse((o) => { if (!o.isMesh) return; for (let q = o; q && q !== F.pivot; q = q.parent) if (!q.visible) return; meshes.push(o); });
  const { H, HB } = rasterizeMeshesHeightGrid(F.pivot, meshes, NX, NZ, x0, x1, z0, z1);
  F._bodyGridFn = null;
  F.grid = { H, NX, NZ, x0, x1, z0, z1 };
  /* pivot-local height at (x, z) of the upper (or, `under`, the lower) surface, or null off the fish */
  F.top = (x, z, under = false) => {
    const H2 = under ? HB : H;
    const u = (x - x0) / (x1 - x0) * NX, v = (z - z0) / (z1 - z0) * NZ;
    if (u < 0 || v < 0 || u > NX || v > NZ) return null;
    const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NZ - 1, Math.floor(v)), fu = u - i, fv = v - j;
    const g = (a, b) => H2[b * (NX + 1) + a];
    const c = [g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)], wts = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
    let s = 0, ws = 0;
    for (let k = 0; k < 4; k++) if (!Number.isNaN(c[k])) { s += c[k] * wts[k]; ws += wts[k]; }
    return ws > 0.5 ? s / ws : null;
  };
  /* world height of the fish's top at world (x, z): through the pivot's whole world transform,
     so a part carried in another group (a tail on a joint) answers in the right place */
  const _inv = new THREE.Matrix4(), _q = V3();
  F.topWorld = (x, z) => {
    F.pivot.updateWorldMatrix(true, false);
    /* on its edge (mid-turn, or held up) a fish has no "top" over a column of the counter: the
       space under it is free, so nothing is lifted over it */
    if (Math.abs(F.pivot.matrixWorld.elements[5]) < 0.5 * Math.hypot(F.pivot.matrixWorld.elements[4], F.pivot.matrixWorld.elements[5], F.pivot.matrixWorld.elements[6])) return null;
    _inv.copy(F.pivot.matrixWorld).invert();
    // the vertical line through (x, z) meets the pivot's horizontal plane near the fish's middle
    _q.set(x, F.pivot.matrixWorld.elements[13], z).applyMatrix4(_inv);
    // turned over (its own up pointing down), what faces the ceiling is its underside
    const y = F.top(_q.x, _q.z, F.pivot.matrixWorld.elements[5] < 0);
    if (y == null) return null;
    return _q.set(_q.x, y, _q.z).applyMatrix4(F.pivot.matrixWorld).y;
  };
}

/* Height of the fish's upper flank above the pivot, at pivot-local (x, z); null off the body.
   Cuts and garnish sit on the real surface, not on a guessed plane. */
const _ray = new THREE.Raycaster();
const COOK_CORNEA_DONE = new THREE.Color(0x9f978c);
function flankY(F, x, z) {
  if (!F.body) return null;
  if (!F._bodyGridFn) {
    const NX = 96, NZ = 32;
    const L = F.len, x0 = -0.62 * L, x1 = 0.62 * L, z0 = -F.w * 0.75, z1 = F.w * 0.75;
    const { H } = rasterizeMeshesHeightGrid(F.pivot, [F.body], NX, NZ, x0, x1, z0, z1);
    F._bodyGridFn = (qx, qz) => {
      const u = (qx - x0) / (x1 - x0) * NX, v = (qz - z0) / (z1 - z0) * NZ;
      if (u < 0 || v < 0 || u > NX || v > NZ) return null;
      const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NZ - 1, Math.floor(v)), fu = u - i, fv = v - j;
      const g = (a, b) => H[b * (NX + 1) + a];
      const c = [g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)];
      const wts = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
      let s = 0, ws = 0;
      for (let k = 0; k < 4; k++) if (!Number.isNaN(c[k])) { s += c[k] * wts[k]; ws += wts[k]; }
      return ws > 0.5 ? s / ws : null;
    };
  }
  return F._bodyGridFn(x, z);
}

/* k: how cooked (0..1) toward colour col; gloss: sauce or oil on the skin (0..1);
   crust: crisp Maillard golden-amber surface with glistening hot-oil clearcoat (0..1). */
function cookFish(F, k, col, gloss = 0, crust = 0) {
  F.CU.k.value = k;
  F.CU.col.value.set(col);
  F.CU.crust.value = crust;
  const st = F.CU.steam.value, br = F.CU.braise.value;
  F.CU.wet.value = Math.max(0, 1 - Math.max(k, crust, st, F.CU.fried.value) * 1.5);
  for (const m of F.mats) {
    const b = m.userData.base;
    const finMat = m.userData.fin;
    if (m.userData.cornea) {
      const cooked = Math.max(k, crust, st, F.CU.fried.value, F.CU.sear.value);
      m.opacity = lerp(b.op ?? 0.16, 0.05, cooked);
      if (m.color && b.col) m.color.copy(b.col).lerp(COOK_CORNEA_DONE, cooked * 0.55);
      m.roughness = lerp(b.r, 0.24, cooked * 0.8);
      m.envMapIntensity = lerp(0.42, 0.18, cooked);
      continue;
    }
    if (m.clearcoat !== undefined) {
      let cc = lerp(b.cc, 0.94, gloss);
      let ccr = lerp(b.ccr, 0.055, gloss);
      if (st > 0.01) { cc = lerp(cc, 0.88, st * 0.7); ccr = lerp(ccr, 0.07, st * 0.7); }
      if (br > 0.01) { cc = lerp(cc, 0.96, br); ccr = lerp(ccr, 0.05, br); }
      if (crust > 0.01) { cc = lerp(cc, Math.max(0.78, gloss * 0.96), crust); ccr = lerp(ccr, Math.min(0.12, lerp(0.12, 0.045, gloss)), crust); }
      m.clearcoat = finMat ? lerp(0.28, 0.65, Math.max(gloss, br, crust * 0.7)) : Math.max(0.12, cc);
      m.clearcoatRoughness = finMat ? 0.18 : ccr;
      if (m.iridescence !== undefined) m.iridescence = lerp(m.userData.base.ir || 0, st * 0.18, Math.max(k, crust, st));
    }
    const raw = F.CU.wet.value;
    let rgh = lerp(b.r, 0.16, gloss);
    if (st > 0.01) rgh = lerp(rgh, 0.20, st * 0.7);
    if (br > 0.01) rgh = lerp(rgh, 0.15, br);
    if (crust > 0.01) rgh = lerp(rgh, 0.24, crust * (1 - gloss * 0.6));
    m.roughness = finMat ? 0.30 : rgh * lerp(1, 0.55, raw);
    if (b.mt === undefined) b.mt = m.metalness || 0;
    m.metalness = lerp(b.mt, 0, Math.max(crust, k, st));
    if (m.sheen !== undefined) {
      if (b.sh === undefined) b.sh = m.sheen || 0;
      m.sheen = lerp(b.sh, 0.52, Math.max(st, br * 0.6, crust * 0.4));
      if (st > 0.01) m.sheenColor.setRGB(1.0, 0.96, 0.88);
      else if (br > 0.01) m.sheenColor.setRGB(0.95, 0.48, 0.22);
      else if (crust > 0.01) m.sheenColor.setRGB(1.0, 0.78, 0.42);
    }
    m.envMapIntensity = finMat ? 0.72 : lerp(0.96, 1.24, Math.max(gloss, br, st * 0.7, raw * 0.6));
  }
}

/* ---------- drips: round, lit points that fall and die on a surface ---------- */
let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const [c, g] = makeCanvas(64);
  const gr = g.createRadialGradient(32, 30, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}
class Drips {
  constructor(parent, n = 120, { color = 0xd8ecff, size = 0.006, opacity = 0.85, grav = 9.8 } = {}) {
    this.n = n; this.grav = grav;
    this.pos = new Float32Array(n * 3).fill(-999);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.PointsMaterial({ color, size, map: dotTexture(), transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    parent.add(this.points);
    this.d = Array.from({ length: n }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floor: 0 }));
    this.i = 0;
  }
  spawn(x, y, z, spread = 0.01, { vx = 0, vy = 0, vz = 0, burst = 0, floor = 0 } = {}) {
    const d = this.d[this.i]; this.i = (this.i + 1) % this.n;
    d.on = true; d.x = x + rand(-spread, spread); d.y = y; d.z = z + rand(-spread, spread);
    d.vx = vx + (burst ? rand(-burst, burst) : 0);
    d.vy = vy + (burst ? rand(0.3, 1) * burst * 1.4 : 0);
    d.vz = vz + (burst ? rand(-burst, burst) : 0);
    d.floor = floor;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      const d = this.d[i];
      if (d.on) {
        d.vy -= this.grav * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        if (d.y < d.floor) d.on = false;
      }
      this.pos[i * 3] = d.on ? d.x : -999;
      this.pos[i * 3 + 1] = d.on ? d.y : -999;
      this.pos[i * 3 + 2] = d.on ? d.z : -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
  clear() { for (const d of this.d) d.on = false; }
  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}

/* ---------- steam: soft billowing volumes, not grey discs ---------- */
/* Each puff is a camera-facing card shaded by two octaves of moving noise. It is lit from
   above (bright crown, darker belly), thins out at its edges, grows and slows as it rises,
   and fades out where it meets the surface below, so it never shows a hard card edge. */
const STEAM_VS = `
  attribute vec3 aOrigin; attribute vec4 aParams; attribute vec3 aDrift; attribute float aAlpha;
  attribute vec3 aTint;
  uniform float uTime; uniform vec3 uKeyDir; uniform vec3 uKeyCol;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vAge;
  varying float vVz; varying vec3 vLit; varying vec3 vTint; varying float vLow;
  void main(){
    float age = (uTime - aParams.y) / max(0.001, aParams.z);
    vUv = uv; vSeed = aParams.w; vA = 0.0; vAge = age; vTint = aTint;
    if (age < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    /* A puff leaves small and dense and swells as it slows: the growth is front-loaded, so the
       early frames are a thin column rather than a card that appears already at full size. */
    float grow = 0.24 + 2.18 * pow(age, 0.50);
    float rise = (1.0 - pow(1.0 - age, 2.15)) * 0.38 * (0.62 + aDrift.y * 12.0);
    vec3 p = aOrigin + vec3(aDrift.x, 0.0, aDrift.z) * age + vec3(0.0, rise, 0.0);
    // a column leans as it climbs and the air moves it
    p.x += sin(age * 3.4 + aParams.w * 11.0) * 0.045 * age * age + age * age * 0.035;
    p.z += cos(age * 3.0 + aParams.w * 7.0) * 0.03 * age * age;
    vec3 vb = (viewMatrix * vec4(p, 1.0)).xyz;
    float s = aParams.x * grow;
    float ang = aParams.w * 6.28 + age * (aParams.w - 0.5) * 1.6;
    vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * position.xy;
    // taller than wide, as a wisp of steam is
    vb += vec3(q.x * s * 0.78, q.y * s * 1.52, 0.0);
    // low puffs are the hot dark ones; the veil thins as it lifts
    vLow = 1.0 - smoothstep(0.0, 0.5, age);
    vA = aAlpha * smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.3, 1.0, age));
    vVz = vb.z;
    // the key light on the puff: steam is bright on the side the lamp is on
    vec3 ld = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
    vLit = uKeyCol * (0.55 + 0.75 * clamp(dot(normalize(vec3(q.x, q.y, 0.6)), ld), 0.0, 1.0));
    gl_Position = projectionMatrix * vec4(vb, 1.0);
  }`;
const STEAM_FS = `
  uniform float uTime; uniform vec3 uTint; uniform float uOpacity;
  uniform sampler2D uDepth; uniform vec2 uRes; uniform vec2 uCam; uniform float uSoft;
  varying vec2 vUv; varying float vA; varying float vSeed; varying float vAge;
  varying float vVz; varying vec3 vLit; varying vec3 vTint; varying float vLow;
  float viewZ(float d){ return (uCam.x * uCam.y) / ((uCam.y - uCam.x) * d - uCam.y); }
  float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p){ float s = 0.0, a = 0.55; for (int i = 0; i < 5; i++) { s += n2(p) * a; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
  void main(){
    vec2 q = vUv - 0.5;
    // stretch the sampling vertically so the wisps stream up instead of sitting as discs
    vec2 qq = vec2(q.x * 1.15, q.y * 0.72);
    float d = length(qq) * 2.0;
    // domain-warped noise: wisps curl into each other instead of sitting as blobs
    vec2 w = vec2(fbm(qq * 3.1 + vSeed * 13.1 + vec2(0.0, -uTime * 0.22)), fbm(qq * 3.1 - vSeed * 7.7 + vec2(uTime * 0.12, 0.0)));
    float n = fbm(qq * 3.6 + w * 1.9 + vec2(vSeed * 21.3, -uTime * 0.3));
    float fine = fbm(qq * 9.0 + w * 2.6 + vec2(vSeed * 7.0, -uTime * 0.42));
    float edge = d + (n - 0.5) * 1.15;
    float mask = smoothstep(1.0, 0.06, edge);
    mask *= mask;
    // torn, feathery edges: the fine octave eats into the silhouette
    mask *= smoothstep(0.18, 0.72, fine * 0.55 + n * 0.65);
    // older puffs are thinner and more torn
    mask *= mix(1.0, smoothstep(0.2, 0.8, n), vAge * 0.75);
    float lit = 0.62 + 0.58 * smoothstep(-0.55, 0.55, qq.y + (n - 0.5) * 0.7) + 0.24 * fine;
    vec3 tint = vTint * mix(vec3(0.94, 0.88, 0.80), vec3(1.08, 1.02, 0.94), vLow);
    float a = mask * vA * uOpacity * 0.92;
    // soft particles: the card fades out as it meets whatever is behind it, so steam never
    // shows the hard line where it cuts into a pan or a plate
    if (uSoft > 0.5) {
      float sceneZ = viewZ(texture2D(uDepth, gl_FragCoord.xy / uRes).x);
      a *= clamp((vVz - sceneZ) / 0.09, 0.0, 1.0);
    }
    gl_FragColor = vec4(tint * lit * vLit, a);
  }`;

class Steam {
  constructor(scene, n = 150) {
    this.n = n;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    this.origin = new Float32Array(n * 3).fill(999);
    this.params = new Float32Array(n * 4);
    this.drift = new Float32Array(n * 3);
    this.alpha = new Float32Array(n);
    this.tint = new Float32Array(n * 3).fill(1);
    this._c = new THREE.Color();
    for (let i = 0; i < n; i++) this.params[i * 4 + 1] = -999;
    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(this.origin, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(this.params, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aDrift', new THREE.InstancedBufferAttribute(this.drift, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = n;
    this.material = new THREE.ShaderMaterial({
      vertexShader: STEAM_VS, fragmentShader: STEAM_FS,
      uniforms: {
        uTime: { value: 0 }, uTint: { value: new THREE.Color(0xd9d2c6) }, uOpacity: { value: 1 },
        uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCam: { value: new THREE.Vector2(0.02, 12) },
        uSoft: { value: 0 }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Color(1, 1, 1) }
      },
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.i = 0;
    this.t = 0;
  }
  /* tint: a colour for this puff only (oil smoke is greyer and browner than steam); by
     default the kitchen's steam colour */
  emit(x, y, z, { size = 0.09, life = 2.2, drift = 0.04, alpha = 0.5, rise = 1, tint = null } = {}) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    const c = tint == null ? this.material.uniforms.uTint.value : this._c.set(tint);
    this.tint[i * 3] = c.r; this.tint[i * 3 + 1] = c.g; this.tint[i * 3 + 2] = c.b;
    this.origin[i * 3] = x; this.origin[i * 3 + 1] = y; this.origin[i * 3 + 2] = z;
    this.drift[i * 3] = rand(-drift, drift);
    this.drift[i * 3 + 1] = rise * 0.04;
    this.drift[i * 3 + 2] = rand(-drift, drift);
    // big, thin puffs overlap into a veil; small dense ones read as cotton balls
    this.params[i * 4] = size * 1.7 * rand(0.8, 1.25);
    this.params[i * 4 + 1] = this.t;
    this.params[i * 4 + 2] = life * rand(0.85, 1.15);
    this.params[i * 4 + 3] = Math.random();
    this.alpha[i] = alpha * 0.42;
  }
  update(dt) {
    this.t += dt;
    const g = this.mesh.geometry;
    g.attributes.aOrigin.needsUpdate = true;
    g.attributes.aParams.needsUpdate = true;
    g.attributes.aDrift.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aTint.needsUpdate = true;
    this.material.uniforms.uTime.value = this.t;
  }
  clear() {
    for (let i = 0; i < this.n; i++) this.params[i * 4 + 1] = -999;
    this.mesh.geometry.attributes.aParams.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}

/* ---------- bubbles: domes that swell and pop on oil or braise ---------- */
class Bubbles {
  constructor(parent, n, { r = 0.15, x = 0, y = 0, z = 0, color = 0xfff0d0, size = 0.005, opacity = 0.8, rough = 0.1 } = {}) {
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    parent.add(this.group);
    this.n = n; this.r = r; this.size = size;
    this.mat = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), this.mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.d = Array.from({ length: n }, () => this.fresh({}));
    this.d.forEach((b) => { b.ph = Math.random(); });
    this.active = 0; this.cur = 0; this.inner = 0; this.hole = null;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = V3(); this.s = V3();
  }
  fresh(b) {
    // rings of bubbles hug what sits in the liquid: bias them toward the rim of a hole
    const a = Math.random() * Math.PI * 2;
    let rad = Math.sqrt(Math.random()) * this.r;
    if (this.hole && Math.random() < 0.7) {
      const hx = this.hole.x + Math.cos(a) * (this.hole.rx + rand(0, 0.02));
      const hz = this.hole.z + Math.sin(a) * (this.hole.rz + rand(0, 0.02));
      b.x = hx; b.z = hz;
    } else { b.x = Math.cos(a) * rad; b.z = Math.sin(a) * rad; }
    if (Math.hypot(b.x, b.z) > this.r * 0.96) { const k = (this.r * 0.96) / Math.hypot(b.x, b.z); b.x *= k; b.z *= k; }
    b.ph = 0; b.v = rand(0.7, 2.2); b.s = rand(0.45, 1.25) * (Math.random() < 0.12 ? 2.0 : 1);
    return b;
  }
  update(dt) {
    this.cur = damp(this.cur, this.active, 2.5, dt);
    const live = Math.floor(this.n * clamp(this.cur, 0, 1));
    for (let i = 0; i < this.n; i++) {
      const b = this.d[i];
      if (i >= live) { this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); continue; }
      b.ph += b.v * dt * (0.6 + this.cur);
      if (b.ph > 1) this.fresh(b);
      const grow = smoothstep01(clamp(b.ph / 0.8));
      const pop = b.ph > 0.86 ? 1 - (b.ph - 0.86) / 0.14 : 1;
      const sc = this.size * b.s * grow * pop;
      this.p.set(b.x, 0, b.z);
      this.s.set(sc, sc * 0.75, sc);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
function smoothstep01(u) { return u * u * (3 - 2 * u); }

/* a scrolling ripple normal map for oil and braise surfaces */
let rippleTex = null;
function rippleNormal() {
  if (rippleTex) return rippleTex;
  const [c, g] = makeCanvas(256);
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 3 + Math.random() * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.random() > 0.5 ? 255 : 0;
    gr.addColorStop(0, `rgba(${v},${v},${v},0.16)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.284); g.fill();
  }
  rippleTex = normalsFrom(c, 5);
  rippleTex.repeat.set(2, 2);
  return rippleTex;
}

/* A liquid surface: oil, braise, sauce. Glossy, a little see-through, with moving
   ripples, so it catches the key and the room in its surface. */
/* The film a laid-down fin's membrane becomes: its own ray pattern and ragged edge, but
   drained of the pale blue-white a fin in water is painted with */
let finFilm = null;
function finFilmTex() {
  if (finFilm) return finFilm;
  const [c, g] = makeCanvas(256);
  g.fillStyle = '#3a3833'; g.fillRect(0, 0, 256, 256);
  // rays from the root edge, as a fin has
  for (let i = 0; i < 46; i++) {
    const x = (i / 46) * 256, w = 2 + Math.random() * 3;
    g.fillStyle = `rgba(${70 + Math.random() * 40},${66 + Math.random() * 38},${58 + Math.random() * 34},${0.5 + Math.random() * 0.4})`;
    g.fillRect(x, 0, w, 256);
    g.fillStyle = `rgba(20,19,17,${0.3 + Math.random() * 0.3})`;
    g.fillRect(x + w, 0, 1 + Math.random() * 2, 256);
  }
  // the membrane thins to a ragged margin at its free edge
  for (let i = 0; i < 256; i++) {
    const cut = 256 - Math.round(8 + Math.random() * 20);
    g.clearRect(i, 0, 1, cut);
  }
  finFilm = new THREE.CanvasTexture(c);
  finFilm.colorSpace = THREE.SRGBColorSpace;
  return finFilm;
}
let softEdge = null;
function softEdgeTex() {
  if (softEdge) return softEdge;
  const [c, g] = makeCanvas(128);
  const gd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gd.addColorStop(0, '#fff'); gd.addColorStop(0.72, '#fff'); gd.addColorStop(1, '#000');
  g.fillStyle = gd; g.fillRect(0, 0, 128, 128);
  softEdge = new THREE.CanvasTexture(c);
  return softEdge;
}
/* A liquid surface in a vessel: oil, braise, sauce. It is not a disc — at the wall the
   liquid climbs into a meniscus, and that bright ring is most of what tells the eye there is
   liquid there at all. The body is tinted by how deep it is, the surface takes a fresnel
   sheen at grazing angles, and two layers of ripple normals drift across it. */
function liquid(r, { color = 0x8a5a14, opacity = 0.85, rough = 0.04, seg = 72, flowScale = 1, ripple = 0.12, soft = false, env = 0.6, depth = 0.02, meniscus = 0.0035 } = {}) {
  const t = rippleNormal().clone();
  t.needsUpdate = true;
  t.repeat.set(2.4 * flowScale, 2.4 * flowScale);
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: rough, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
    normalMap: t, normalScale: new THREE.Vector2(ripple, ripple), transparent: true, opacity,
    depthWrite: true, envMapIntensity: env, specularIntensity: 1, ior: 1.47,
    transmission: 0, side: THREE.DoubleSide
  });
  const U = { uRim: { value: 1 }, uDeep: { value: depth }, uTime: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = U.uRim; sh.uniforms.uDeep = U.uDeep; sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vR; varying vec3 vLP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position; vR = length(position.xy);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vR; varying vec3 vLP; uniform float uRim, uDeep, uTime;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        // deeper in the middle: the body of the liquid soaks up more light there
        float deep = smoothstep(uRim, uRim * 0.55, vR);
        diffuseColor.rgb *= mix(1.18, 0.88, deep * clamp(uDeep * 30.0, 0.0, 1.0));
        // the meniscus: a bright wetted line where the liquid climbs the wall
        float men = smoothstep(uRim * 0.965, uRim * 0.999, vR);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.9 + vec3(0.05, 0.035, 0.012), men * 0.85);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.015, smoothstep(0.9, 1.0, vR / max(0.0001, uRim)));`)
      .replace('#include <opaque_fragment>', `
      {
        // fresnel: at a grazing angle a liquid turns into a mirror of the room
        vec3 Vv = normalize(vViewPosition);
        float f = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 4.0);
        // the room in the surface, coloured by what it is reflected in
        outgoingLight += mix(vec3(0.5, 0.45, 0.38), normalize(diffuseColor.rgb + 1e-4) * 0.6, 0.55) * f * 0.45;
        diffuseColor.a = min(1.0, diffuseColor.a + f * 0.35);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'cook-liquid';
  /* the surface: flat to 96% of the radius, then it curls up the wall */
  const NR = 18, pos = [], idx = [], nor = [];
  for (let j = 0; j <= NR; j++) {
    const k = j / NR;
    const rr = r * (k < 0.86 ? k / 0.86 * 0.96 : 0.96 + (k - 0.86) / 0.14 * 0.04);
    const climb = k < 0.86 ? 0 : meniscus * Math.pow((k - 0.86) / 0.14, 2.2);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * rr, Math.sin(a) * rr, climb);
      const slope = k < 0.86 ? 0 : (meniscus / (r * 0.04)) * 2.2 * Math.pow((k - 0.86) / 0.14, 1.2);
      const n = new THREE.Vector3(-Math.cos(a) * slope, -Math.sin(a) * slope, 1).normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const uvs = [];
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= seg; i++) {
    const k = j / NR, rr = r * k, a = (i / seg) * Math.PI * 2;
    uvs.push(0.5 + Math.cos(a) * rr / (2 * r), 0.5 + Math.sin(a) * rr / (2 * r));
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  if (soft) { m.alphaMap = softEdgeTex(); m.transparent = true; m.depthWrite = false; }
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  U.uRim.value = r;
  mesh.userData.U = U;
  mesh.userData.flow = (dt, speed = 1) => {
    t.offset.x += dt * 0.02 * speed; t.offset.y += dt * 0.013 * speed;
    U.uTime.value += dt;
    // the rim follows the mesh's own scale, so a pool that grows keeps its meniscus
    U.uRim.value = r;
  };
  return mesh;
}

/* ------------------------------------------------------------------ camera */

/* Keys are authored around a subject: where to look, from which side (azimuth from the
   front, degrees), how high (elevation, degrees), how far, and the lens. Between keys the
   values run on a Catmull-Rom curve, so the camera glides through keys instead of stopping
   at each one. */
function crSample(keys, t, field) {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0][field];
  if (t >= keys[n - 1].t) return keys[n - 1][field];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const dt = Math.max(1e-3, k2.t - k1.t);
  const u = clamp((t - k1.t) / dt);
  const val = (k, j) => (Array.isArray(k[field]) ? k[field][j] : k[field]);
  const dim = Array.isArray(k1[field]) ? k1[field].length : 1;
  const out = [];
  for (let j = 0; j < dim; j++) {
    const p0 = val(k0, j), p1 = val(k1, j), p2 = val(k2, j), p3 = val(k3, j);
    const m1 = (k2.t - k0.t) > 1e-3 ? ((p2 - p0) / (k2.t - k0.t)) * dt : 0;
    const m2 = (k3.t - k1.t) > 1e-3 ? ((p3 - p1) / (k3.t - k1.t)) * dt : 0;
    // damp the tangents a little so long holds do not overshoot
    const a = 0.8;
    const u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 * a + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2 * a);
  }
  return dim === 1 ? out[0] : out;
}
const drift = (t, s) => Math.sin(t * 0.37 + s) * 0.55 + Math.sin(t * 0.91 + s * 2.3) * 0.3 + Math.sin(t * 1.73 + s * 4.1) * 0.15;

/* ------------------------------------------------------------------ room */

function sizedMat(name, w, h, tint = null) {
  const m = mat(name).clone();
  m.userData.shared = false;
  for (const k of ['map', 'normalMap', 'roughnessMap']) {
    if (m[k]) { m[k] = m[k].clone(); m[k].needsUpdate = true; m[k].repeat.set(w, h); m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; }
  }
  if (tint != null) m.color.setHex(tint);
  return m;
}
function counter(w, d, matName, { tint = null, rep = 1.4 } = {}) {
  const g = new THREE.Group();
  const cm = sizedMat(matName, w * rep, d * rep, tint);
  if (matName === 'steel') { cm.normalScale.set(0.12, 0.12); cm.roughness = 0.46; }
  add(g, new RoundedBoxGeometry(w, 0.06, d, 3, 0.008), cm, 0, -0.03, 0);
  return g;
}
/* the room behind the counter: a back wall with a material, a few things on it */
function wallPlane(w, h, z, m) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.set(0, h / 2 - 0.02, z);
  p.receiveShadow = true;
  return p;
}
/* warm points of light far behind the subject: out of focus they bloom into bokeh discs */
function bokeh(parent, n, { x0 = -1, x1 = 1, y0 = 0.3, y1 = 0.6, z = -0.58, color = 0xffc080, size = 0.008, power = 6, rng = Math.random } = {}) {
  const c = new THREE.Color(color).multiplyScalar(power);
  const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: true });
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(size * (0.6 + rng() * 0.8), 10, 8), m);
    s.position.set(lerp(x0, x1, (i + rng() * 0.6) / n), lerp(y0, y1, rng()), z + rng() * 0.05);
    parent.add(s);
  }
}
/* a lamp over the station: the bright shade is visible, its light comes from the rig */
function pendant(parent, x, y, z, { color = 0xffd2a0, r = 0.07 } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const shade = lathe([[0.004, 0.06], [r * 0.3, 0.05], [r * 0.8, 0.02], [r, 0.0], [r * 0.98, -0.004], [r * 0.78, 0.016], [r * 0.28, 0.046], [0.004, 0.056]], 'blackSteel', 32);
  g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(5) }));
  bulb.position.y = 0.006;
  g.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 1.2, 6), mat('rubber'));
  cord.position.y = 0.66;
  g.add(cord);
  parent.add(g);
  return g;
}

/* ------------------------------------------------------------------ more props */

/* The wrap. Not a boat of crumpled paper: a sheet of lined kraft folded into a packet with
   real creases — the bottom panel flat on the board, the sides folded up along two straight
   creases, the top flaps folded over each other, both ends pinched in. `wrap(u)` runs the fold
   from flat (0) to closed (1), the crease lines appearing as the paper turns. Grease soaks
   through where the fish touches it, and there the paper lets light through. */
function paperPacket(len, r) {
  const NX = 34, NY = 40;
  const geo = new THREE.PlaneGeometry(1, 1, NX, NY);
  const m = mat('paper').clone(); m.userData.shared = false;
  m.side = THREE.DoubleSide;
  m.transparent = true;
  m.roughness = 0.82;
  const U = { uGrease: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrease = U.uGrease;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPk = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vPk; uniform float uGrease; float pkG = 0.0;
      float pkH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float pkN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(pkH(i), pkH(i + vec2(1.0, 0.0)), f.x), mix(pkH(i + vec2(0.0, 1.0)), pkH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        // greaseproof street paper: off-white, a fibre tone, a printed red band near each edge
        vec3 pc = pow(vec3(0.93, 0.9, 0.83), vec3(2.2)) * (0.94 + 0.08 * pkN(vPk * vec2(80.0, 60.0)));
        float ev = abs(vPk.y - 0.5);
        float band = smoothstep(0.405, 0.41, ev) * (1.0 - smoothstep(0.445, 0.45, ev));
        float motif = step(0.5, fract(vPk.x * 18.0 + step(0.43, ev) * 0.5));
        float hair = smoothstep(0.392, 0.395, ev) * (1.0 - smoothstep(0.397, 0.4, ev));
        vec3 red = pow(vec3(0.72, 0.12, 0.08), vec3(2.2));
        pc = mix(pc, red, max(band * mix(0.75, 1.0, motif), hair));
        // grease: blotches soaked through where the hot fish touches the paper, translucent
        float blot = pkN(vPk * vec2(9.0, 7.0)) * 0.6 + pkN(vPk * vec2(28.0, 22.0)) * 0.4;
        float contact = 1.0 - smoothstep(0.12, 0.36, ev);
        float g = smoothstep(0.64, 0.72, blot + uGrease * 0.3 * contact) * uGrease * 0.85;
        pkG = g;
        pc = mix(pc, pc * vec3(0.78, 0.68, 0.48), g);
        diffuseColor.rgb = pc;
        diffuseColor.a = mix(1.0, 0.92, g);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(0.86, 0.45, pkG);`);
  };
  m.customProgramCacheKey = () => 'cook-packet';
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.U = U;
  const [ry, rz] = Array.isArray(r) ? r : [r, r];
  const H = ry * 2, W = rz;                       // packet height and half-width
  const cr = Math.min(0.0022, H * 0.12);          // paper creases sharp: it turns through millimetres
  /* the packet's cross-section as a walk from the bottom centre: out along the floor, up the
     side through a crease, across the top, and the flap laid over the middle */
  const perim = [];
  {
    const seg = (ax, ay, bx, by, n) => { for (let k = 1; k <= n; k++) perim.push([lerp(ax, bx, k / n), lerp(ay, by, k / n)]); };
    const arc = (cx, cy, a0, a1, n) => { for (let k = 1; k <= n; k++) { const a = lerp(a0, a1, k / n); perim.push([cx + Math.cos(a) * cr, cy + Math.sin(a) * cr]); } };
    perim.push([0, 0]);
    seg(0, 0, W - cr, 0, 6);                         // the floor
    arc(W - cr, cr, -Math.PI / 2, 0, 3);             // the bottom corner
    seg(W, cr, W * 0.8, H - cr, 6);                  // the side, leaning in over the fish
    arc(W * 0.8 - cr, H - cr, 0, Math.PI / 2, 3);    // the top corner
    seg(W * 0.8 - cr, H, -W * 0.7, H - cr * 0.35, 8); // the flap, laid right across the top
  }
  const total = perim.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - perim[i - 1][0], p[1] - perim[i - 1][1]) : 0), 0);
  const cum = [0];
  for (let i = 1; i < perim.length; i++) cum.push(cum[i - 1] + Math.hypot(perim[i][0] - perim[i - 1][0], perim[i][1] - perim[i - 1][1]));
  const at = (sAbs) => {
    const sgn = sAbs < 0 ? -1 : 1, d = Math.min(Math.abs(sAbs), total);
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const u = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [sgn * lerp(perim[i - 1][0], perim[i][0], u), lerp(perim[i - 1][1], perim[i][1], u)];
  };
  const seed = Array.from({ length: (NX + 1) * (NY + 1) }, () => Math.random());
  mesh.userData.wrap = (spread) => {
    const p = geo.attributes.position;
    const e = clamp(spread) * clamp(spread) * (3 - 2 * clamp(spread));
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * (NX + 1) + i;
        const u = i / NX - 0.5, v = j / NY - 0.5;
        const sArc = v * 2 * total;
        // the ends of the parcel pinch in as the sides come up
        // the ends stay open (head and tail out), only a slight flare of the paper at each end
        const endK = 1 + Math.pow(clamp((Math.abs(u) - 0.3) / 0.2), 2) * 0.12 * e;
        const [tz, ty] = at(sArc);
        // the fold runs from the middle of the sheet out to its edges
        const local = clamp(e * 1.45 - Math.abs(v) * 0.35);
        const y = lerp(0, ty, local);
        const z = lerp(sArc, tz, local);
        // paper is stiff: it only ripples, and only where it has not been pressed flat
        const rip = (seed[k] - 0.5) * 0.0012 * (0.3 + e) + Math.sin(u * 17 + v * 29) * 0.0007 * e;
        p.setXYZ(k, u * len, y * endK + rip, z * endK);
      }
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  };
  mesh.userData.wrap(0);
  mesh.userData.at = (u, v) => {
    const i = Math.round((u + 0.5) * NX), j = Math.round((v + 0.5) * NY);
    const p = mesh.geometry.attributes.position;
    const k = j * (NX + 1) + i;
    return V3(p.getX(k), p.getY(k), p.getZ(k));
  };
  return mesh;
}
const paperSleeve = paperPacket;

/* a wide perforated oval strainer on a long handle, for lifting a whole fish out of a braise.
   Dish at the origin (floor `floor` below the rim), handle toward +x. */
function flatStrainer(rx, rz = rx, depth = 0.018) {
  const g = new THREE.Group();
  g.name = 'flatStrainer';
  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#000';
  for (let y = 8; y < 256; y += 16) for (let x = 8 + ((y / 16) % 2) * 8; x < 256; x += 16) { ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 6.284); ctx.fill(); }
  const holes = new THREE.CanvasTexture(c);
  holes.wrapS = holes.wrapT = THREE.RepeatWrapping;
  const sm = mat('steel').clone(); sm.userData.shared = false;
  sm.alphaMap = holes; sm.alphaTest = 0.5; sm.side = THREE.DoubleSide;
  sm.color.setHex(0x8e949a); sm.roughness = 0.52; sm.clearcoat = 0.1; sm.envMapIntensity = 0.5;
  const NU = 40, NV = 10, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const r = j / NV;
    for (let i = 0; i <= NU; i++) {
      const a = (i / NU) * Math.PI * 2, x = Math.cos(a) * rx * r, z = Math.sin(a) * rz * r;
      pos.push(x, -depth * (1 - Math.pow(r, 3)), z); uv.push(x / 0.13, z / 0.13);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  dg.setIndex(idx); dg.computeVertexNormals();
  g.add(new THREE.Mesh(dg, sm));
  const rimPts = [];
  for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; rimPts.push(V3(Math.cos(a) * rx, 0, Math.sin(a) * rz)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 96, 0.0028, 8, true), mat('steel')));
  const curve = new THREE.CatmullRomCurve3([V3(rx - 0.004, 0.0, 0), V3(rx + 0.04, 0.02, 0), V3(rx + 0.12, 0.05, 0), V3(rx + 0.2, 0.065, 0)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.004, 8, false), mat('steel')));
  const hl = 0.15;
  const hdl = add(g, new THREE.CylinderGeometry(0.0115, 0.0125, hl, 14), mat('woodgrain'), rx + 0.2 + hl / 2 * Math.cos(0.12), 0.065 + hl / 2 * Math.sin(0.12), 0);
  hdl.rotation.z = Math.PI / 2 + 0.12;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.handle = { c: V3(rx + 0.2 + hl * 0.55 * Math.cos(0.12), 0.065 + hl * 0.55 * Math.sin(0.12), 0), axis: V3(-Math.cos(0.12), -Math.sin(0.12), 0), up: V3(0, 1, 0), r: 0.012, kind: 'grip' };
  g.userData.floor = -depth;
  return g;
}

/* an induction hob: black glass with a printed ring */
function hob(w = 0.56) {
  const g = new THREE.Group();
  g.name = 'hob';
  const glass = add(g, new RoundedBoxGeometry(w, 0.008, w, 2, 0.003), new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }), 0, 0.004, 0);
  const ring = new THREE.Mesh(new THREE.RingGeometry(w * 0.3, w * 0.305, 64), new THREE.MeshBasicMaterial({ color: 0x3a3e44 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.0085;
  g.add(ring);
  void glass;
  return g;
}

function garlic() {
  const g = new THREE.Group();
  g.name = 'garlic';
  const m = new THREE.MeshPhysicalMaterial({ color: 0xf1e6d2, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color(0xfff6e8) });
  const b = add(g, new THREE.SphereGeometry(0.012, 14, 10), m, 0, 0.009, 0);
  b.scale.set(1, 0.8, 1.4);
  return g;
}

/* the fillet: a cut side of flesh and a skin side, both of which cook. The flesh turns from
   glassy pink to white, the change rising from the pan; the skin goes gold from the rim in. */
/* The flake: a fillet is not a smooth fairing but a stack of muscle blocks (myomeres) folded
   into nested Ws along the body, each separated by a thin sheet of connective tissue. The
   phase below is the classic chevron — it runs back along the fillet and bends toward the head
   at the flanks — and it is used for the relief here and for the pale septa in the shader. */
const MYO_GLSL = `
  float myoPhase(vec3 p, float L, float W){
    float z = p.z / max(0.001, L);
    float x = clamp(p.x / max(0.001, W), -1.2, 1.2);
    // a W: the fold points forward at the middle of the flank and back at both edges
    float bend = 0.26 * (1.0 - cos(3.1416 * clamp(x * 0.5 + 0.5, 0.0, 1.0) * 2.0)) * 0.5 + 0.1 * abs(x);
    return (z + bend) * 11.0;
  }`;
function makeFillet(L, W, T) {
  const g = new THREE.SphereGeometry(1, 96, 48);
  const p = g.attributes.position;
  const myoPhase = (x, z) => {
    const zz = z / Math.max(0.001, L * 0.5), xx = clamp(x / Math.max(0.001, W), -1.2, 1.2);
    const bend = 0.26 * (1 - Math.cos(Math.PI * clamp(xx * 0.5 + 0.5, 0, 1) * 2)) * 0.5 + 0.1 * Math.abs(xx);
    return (zz + bend) * 11.0;
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = z * 0.5 + 0.5;                      // 0 tail .. 1 head
    // widest two thirds of the way to the head, blunt where the head was cut off
    const wid = Math.pow(Math.sin(Math.PI * (0.08 + 0.6 * s)), 0.7) * (0.55 + 0.45 * s);
    // the back edge (x < 0) is thick muscle, the belly edge thins to a flap
    const back = 1.0 - 0.45 * clamp(x * 0.5 + 0.5, 0, 1);
    let yy = y > 0 ? Math.pow(y, 0.62) * (0.55 + 0.45 * wid) * back : -Math.pow(-y, 0.58) * (0.36 + 0.24 * wid) * back;
    const X = x * W * wid, Z = z * L * 0.5;
    const ph = myoPhase(X, Z);
    const cs = Math.cos(ph * Math.PI * 2);
    const crease = Math.pow(Math.max(0, 0.5 + 0.5 * cs), 1.8);
    if (y > 0) {
      yy += (crease - 0.5) * 0.34 * Math.max(0, y) * (0.4 + 0.6 * wid);
    } else {
      const buckle = Math.sin(Z * 140 + X * 90) * Math.sin(Z * 58 - 1.3) * 0.5 + 0.5;
      yy -= buckle * 0.08 * Math.min(1, -y * 2);
    }
    const edge = Math.pow(clamp((Math.abs(x) - 0.58) / 0.42), 2);
    yy += edge * 0.35 * (0.6 + 0.4 * wid);
    p.setXYZ(i, X, yy * T, Z);
  }
  g.computeVertexNormals();
  const fl = T_flesh();
  const m = new THREE.MeshPhysicalMaterial({
    map: fl.map, normalMap: fl.normalMap, roughness: 0.22, clearcoat: 0.88, clearcoatRoughness: 0.08,
    envMapIntensity: 1.25, sheen: 0.42, sheenColor: new THREE.Color(0xffe8d2)
  });
  const PK = getCookPackKTextures();
  const U = { uSkin: { value: 0 }, uFlesh: { value: 0 }, uT: { value: T }, uW: { value: W }, uLh: { value: L * 0.5 }, packK: PK };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSkin = U.uSkin; sh.uniforms.uFlesh = U.uFlesh; sh.uniforms.uT = U.uT; sh.uniforms.uW = U.uW; sh.uniforms.uLh = U.uLh;
    sh.uniforms.tCookSeared = PK.tSeared; sh.uniforms.tCookBlisterN = PK.tBlisterN; sh.uniforms.tCookWhiteFlake = PK.tWhiteFlake;
    sh.uniforms.uCookMapsMix = PK.uMix; sh.uniforms.uCookReady2 = PK.uReady2;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vOP; varying vec3 vON; uniform float uSkin, uFlesh, uT, uW, uLh;
        uniform sampler2D tCookSeared, tCookBlisterN, tCookWhiteFlake;
        uniform vec4 uCookMapsMix; uniform vec2 uCookReady2;
        float vSkinB = 0.0, vSkinRim = 0.0, vSkinSide = 0.0;
        ${MYO_GLSL}
        float fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float fn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(fh(i), fh(i+vec3(1,0,0)), f.x), mix(fh(i+vec3(0,1,0)), fh(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(fh(i+vec3(0,0,1)), fh(i+vec3(1,0,1)), f.x), mix(fh(i+vec3(0,1,1)), fh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float ph = myoPhase(vOP, uLh, uW);
          float sept = pow(max(0.0, 0.5 + 0.5 * cos(ph * 6.2832)), 5.0);
          float s = clamp((vOP.y + uT * 0.45) / (uT * 1.35), 0.0, 1.0);
          vec3 raw = diffuseColor.rgb * vec3(0.76, 0.52, 0.48);
          vec3 done = vec3(0.58, 0.52, 0.43) * (0.88 + 0.16 * diffuseColor.r);
          float edge = 0.06 + 0.05 * fn(vOP * 280.0);
          float cooked = smoothstep(s - edge, s + edge, uFlesh * 1.15 - 0.05);
          vec3 doneC = mix(done * 0.78, vec3(0.74, 0.69, 0.60), sept);
          vec2 uvS = vec2(vOP.x / max(0.005, uW), vOP.z / max(0.01, uLh));
          if (uCookReady2.x > 0.5) {
            vec3 wfTex = texture2D(tCookWhiteFlake, uvS * vec2(0.85, 1.35) + 0.5).rgb;
            doneC = mix(doneC, wfTex * 0.96, 0.65 * cooked);
          }
          float sear = smoothstep(0.54, 0.86, fn(vec3(vOP.x * 160.0, vOP.z * 95.0, 1.0)));
          doneC = mix(doneC, vec3(0.48, 0.22, 0.04), sear * 0.36 * uFlesh);
          vec3 flesh = mix(raw, doneC, cooked);
          float n = fn(vec3(uvS * vec2(18.0, 32.0), 1.0)) * 0.4 + fn(vec3(uvS * vec2(52.0, 88.0), 2.0)) * 0.6;
          float rim = smoothstep(0.28, 0.96, length(uvS));
          float gold = clamp(uSkin * 1.4 - n * 0.12, 0.0, 1.0);
          vec2 bq = vOP.xz / 0.0042;
          vec2 bi = floor(bq); float bd = 9.0, br = 0.42;
          for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) {
            vec2 c = bi + vec2(float(xx), float(yy));
            vec2 o = vec2(fh(vec3(c, 1.0)), fh(vec3(c, 2.0)));
            float d = length(bq - c - o);
            if (d < bd) { bd = d; br = 0.24 + 0.24 * fh(vec3(c, 3.0)); }
          }
          float bsel = smoothstep(0.32, 0.64, fn(vec3(uvS * vec2(14.0, 24.0), 3.0))) * (0.45 + 0.55 * rim);
          float blister = (1.0 - smoothstep(br * 0.42, br, bd)) * bsel;
          float ring = smoothstep(br * 0.72, br, bd) * (1.0 - smoothstep(br, br * 1.32, bd)) * bsel;
          vec3 mGold = vec3(0.79, 0.39, 0.068);
          vec3 mAmber = vec3(0.48, 0.148, 0.017);
          vec3 mChestnut = vec3(0.155, 0.038, 0.005);
          float searP = fn(vec3(uvS * vec2(5.5, 9.5), 4.0)) * 0.58 + fn(vec3(uvS * vec2(16.0, 28.0), 5.0)) * 0.42;
          vec3 crisp = mix(mGold, mAmber, smoothstep(0.22, 0.72, searP));
          crisp = mix(crisp, mChestnut, clamp(smoothstep(0.62, 0.92, searP) * 0.52 + rim * 0.36, 0.0, 0.68));
          // Organic warped diamond scales + rich Maillard caramel-gold pan sear!
          vec2 warp = vec2(fn(vec3(uvS * 8.0, 7.1)), fn(vec3(uvS * 8.0, 13.7))) - 0.5;
          vec2 uvW = uvS + warp * 0.08;
          float scA = abs(sin((uvW.y * 18.0 + uvW.x * 6.5) * 3.14159));
          float scB = abs(sin((uvW.y * 18.0 - uvW.x * 6.5) * 3.14159));
          float diaScale = smoothstep(0.76, 0.99, max(scA, scB));
          crisp = mix(crisp, mChestnut, diaScale * 0.22);
          crisp = mix(crisp, vec3(0.92, 0.52, 0.10), blister * 0.72);
          crisp = mix(crisp, mChestnut, ring * 0.42);
          if (uCookMapsMix.z > 0.5) {
            vec3 psTex = texture2D(tCookSeared, uvS * vec2(0.95, 1.45) + 0.5).rgb;
            crisp = mix(crisp, psTex * 1.05, 0.74);
          }
          vec3 rawSilver = vec3(0.38, 0.41, 0.44) * (0.85 + 0.25 * (1.0 - diaScale));
          vec3 skin = mix(rawSilver, crisp, gold);
          vSkinB = (blister * 0.85 + (1.0 - diaScale) * 0.30) * gold; vSkinRim = rim;
          float skinSide = smoothstep(0.12, -0.28, vON.y);
          vSkinSide = skinSide;
          diffuseColor.rgb = mix(flesh, skin, skinSide);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.20, uFlesh * 0.55);
        roughnessFactor = mix(roughnessFactor, mix(0.16, 0.05, clamp(vSkinB, 0.0, 1.0)), vSkinSide * uSkin);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 uvS2 = vec2(vOP.x / max(0.005, uW), vOP.z / max(0.01, uLh));
          float scN = sin((uvS2.y * 18.0 + uvS2.x * 6.5) * 3.14159) * sin((uvS2.y * 18.0 - uvS2.x * 6.5) * 3.14159);
          float hb = vSkinB * 1.85 + scN * 0.32 * uSkin;
          vec3 sp = -vViewPosition; vec3 sx = dFdx(sp), sy = dFdy(sp);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec2 dh = vec2(dFdx(hb), dFdy(hb)) * 0.0022 * vSkinSide;
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
          if (uSkin > 0.001 && vSkinSide > 0.01 && uCookMapsMix.w > 0.5) {
            vec2 uvBl = uvS2 * vec2(1.4, 2.1) + 0.5;
            vec2 duv1 = dFdx(uvBl), duv2 = dFdy(uvBl);
            vec3 tBl = r1 * duv1.x + r2 * duv2.x;
            vec3 bBl = r1 * duv1.y + r2 * duv2.y;
            float dBl = max(dot(tBl, tBl), dot(bBl, bBl));
            if (dBl > 1e-10) {
              vec3 blN = texture2D(tCookBlisterN, uvBl).xyz * 2.0 - 1.0;
              normal = normalize(normal + (tBl * blN.x + bBl * blN.y) * (inversesqrt(dBl) * 0.68 * vSkinSide * uSkin));
            }
          }
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(material.clearcoat, 0.96, vSkinSide * uSkin);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.045, vSkinSide * uSkin);
        #endif`);
  };
  m.customProgramCacheKey = () => 'cook-fillet5';
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  const topWorld = (x, z) => {
    mesh.updateWorldMatrix(true, false);
    _ray.set(V3(x, mesh.matrixWorld.elements[13] + T * 2, z), V3(0, -1, 0));
    let hit = _ray.intersectObject(mesh, false)[0];
    // At a shared vertex, rounding can put the ray outside both adjacent triangles.
    if (!hit) {
      _ray.ray.origin.x += 0.000001;
      hit = _ray.intersectObject(mesh, false)[0];
    }
    return hit ? hit.point.y : null;
  };
  return { mesh, U, topWorld };
}
const T_flesh = () => T.flesh();

/* ------------------------------------------------------------------ choreography helpers */

/* piecewise eased keyframes: [[t, value], ...] where value is a number or an array */
function kf(t, arr) {
  if (t <= arr[0][0]) return arr[0][1];
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (t <= b[0]) {
      const u = easeIO(clamp((t - a[0]) / Math.max(1e-4, b[0] - a[0])));
      if (Array.isArray(a[1])) return a[1].map((v, j) => lerp(v, b[1][j], u));
      return lerp(a[1], b[1], u);
    }
  }
  return arr[arr.length - 1][1];
}
const bump = (u) => Math.sin(Math.PI * clamp(u));            // 0 → 1 → 0 over a move
const smooth = (a, b, t) => seg(t, a, b);                     // eased 0 → 1 between a and b
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
function qOf(x, y, z, out = new THREE.Quaternion()) { return out.setFromEuler(_e.set(x, y, z, 'YXZ')); }
/* How high a fish's pivot must sit over a lathed dish's centre so that no part of it is below
   the dish's top surface: the dish's own profile (its inner, upper run) at every vertex of the
   fish, the fish lying unrotated with its middle over the dish's middle. A long fish on an oval
   plate rides up where the well rises toward the rim, instead of sinking into the glaze. */
function restHeight(F, dish) {
  let mesh = null;
  dish.traverse((o) => { if (o.isMesh && o.userData.prof && !mesh) mesh = o; });
  if (!mesh) return F.h / 2;
  const prof = mesh.userData.prof;
  // the upper surface: from the outermost point of the profile back toward the axis
  let k0 = 0; for (let i = 1; i < prof.length; i++) if (prof[i][0] > prof[k0][0]) k0 = i;
  const top = prof.slice(k0).sort((a, b) => a[0] - b[0]);
  const sx = mesh.scale.x * dish.scale.x, sz = mesh.scale.z * dish.scale.z, sy = mesh.scale.y * dish.scale.y;
  const yAt = (dx, dz) => {
    const r = Math.hypot(dx / sx, dz / sz);
    if (r >= top[top.length - 1][0]) return -1;   // off the dish
    for (let i = 1; i < top.length; i++) if (r <= top[i][0]) { const [r0, y0] = top[i - 1], [r1, y1] = top[i]; return lerp(y0, y1, (r - r0) / Math.max(1e-6, r1 - r0)) * sy; }
    return top[top.length - 1][1] * sy;
  };
  const p0 = F.pivot.position.clone(), q0 = F.pivot.quaternion.clone();
  F.pivot.position.set(0, 0, 0); F.pivot.quaternion.identity(); F.pivot.updateMatrixWorld(true);
  let need = -1e9; const v = V3();
  F.fish.group.traverse((o) => {
    if (!o.isMesh || !o.visible || o.isInstancedMesh || (o.material && o.material.transparent)) return;
    let vis = true;
    for (let q = o; q && q !== F.pivot; q = q.parent) {
      if (!q.visible || (q.userData && q.userData.noClip)) { vis = false; break; }
    }
    if (!vis) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const y = yAt(v.x, v.z); if (y > -1) need = Math.max(need, y - v.y); }
  });
  F.pivot.position.copy(p0); F.pivot.quaternion.copy(q0); F.pivot.updateMatrixWorld(true);
  return need + 0.0020;
}

/* The fins of a whole fish, laid on the dish. A fin built for water stands clear of the body:
   the dorsal stands off the back, the caudal runs out past the tail, the anal hangs under the
   belly. Laid on the plate it folds along the skin, so each fin vertex that stands outside the
   body's own silhouette in the flank plane (z along the body, y across it) is brought back
   onto the nearest point of that silhouette, a millimetre proud of it, and only the part of
   the fin beyond the body's own outline keeps a little of its spread. Called by every dish that
   plates the whole fish on a dish or a steamer floor; returns the height the body needs anyway
   (restHeight), measured with the fins folded. */
function layFinsOnDish(F, dish = null, fold = 0.45) {
  foldFins(F, fold);
  return dish ? restHeight(F, dish) : F.h / 2;
}
function foldFins(F, fold = 0.45) {
  const group = F.fish.group;
  let body = null;
  group.traverse((o) => { if (o.isMesh && !o.material.transparent && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o; });
  if (!body) return F.h / 2;
  /* the body's silhouette in the (z, y) plane, as a per-z band: the highest and lowest skin
     at that station, and the half width of the flank (x) there */
  const NB = 96;
  const bp = body.geometry.attributes.position;
  let z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < bp.count; i++) { const z = bp.getZ(i); if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const bandOf = (z) => clamp(Math.floor((z - z0) / Math.max(1e-6, z1 - z0) * NB), 0, NB - 1);
  const top = new Float32Array(NB).fill(-1e9), bot = new Float32Array(NB).fill(1e9), wid = new Float32Array(NB).fill(0);
  for (let i = 0; i < bp.count; i++) {
    const b = bandOf(bp.getZ(i)), y = bp.getY(i), x = Math.abs(bp.getX(i));
    if (y > top[b]) top[b] = y; if (y < bot[b]) bot[b] = y; if (x > wid[b]) wid[b] = x;
  }
  for (let k = 1; k < NB; k++) if (top[k] < -1e8) { top[k] = top[k - 1]; bot[k] = bot[k - 1]; wid[k] = wid[k - 1]; }
  for (let k = NB - 2; k >= 0; k--) if (top[k] < -1e8) { top[k] = top[k + 1]; bot[k] = bot[k + 1]; wid[k] = wid[k + 1]; }
  const at = (arr, z) => { const u = clamp((z - z0) / Math.max(1e-6, z1 - z0) * NB - 0.5, 0, NB - 1); const i = Math.floor(u), j = Math.min(NB - 1, i + 1); return lerp(arr[i], arr[j], u - i); };
  group.traverse((o) => {
    if (!o.isMesh || !o.material.transparent || o.userData.folded || o === body) return;
    // the eye's cornea is transparent too, and it is not a fin
    if (!o.material.map) return;
    o.userData.folded = true;
    const p = o.geometry.attributes.position;
    const rig = o.geometry.attributes.aRig;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const zc = clamp(z, z0, z1);
      const T = at(top, zc), B = at(bot, zc), W = at(wid, zc);
      /* Fold the membrane onto the flank. A fin stands out in three ways: over the back, under
         the belly (both in the plane the body lies in), and off the side of the flank (across
         it). Over the back, it lies down on the higher shoulder of the flank — its tip toward
         the spine, so the fin is seen from above as a strip along the back. Off the side, it
         comes back to the skin. Under the belly it tucks along the lower edge. */
      const eTop = y - T, eBot = B - y, eSide = Math.abs(x) - W;
      const sy = Math.sign(x || 1);
      const part = rig ? rig.getX(i) : -1;
      const isCaudal = part > 0.5 && part < 1.5;
      if (eTop > 0.0005) {
        // Smooth continuous fold (u = 0 stays at x so triangles never tear into vertical sheets!)
        const u = clamp(eTop / 0.055, 0, 1);
        x = lerp(x, sy * W * (isCaudal ? 0.84 : 0.72), u * (isCaudal ? 0.78 : 1.0));
        y = T + Math.min(eTop * (isCaudal ? 0.18 : 0.14), isCaudal ? 0.008 : 0.006);
      } else if (eBot > 0.0005) {
        const u = clamp(eBot / 0.055, 0, 1);
        x = lerp(x, sy * W * (isCaudal ? 0.80 : 0.68), u * (isCaudal ? 0.76 : 1.0));
        y = B - Math.min(eBot * (isCaudal ? 0.18 : 0.14), isCaudal ? 0.007 : 0.005);
      } else if (eSide > 0.0005) {
        x = sy * (W + (isCaudal ? 0.0020 : 0.0010));
      }
      if (z < z0) z = z0 + (z - z0) * (isCaudal ? 0.78 : 0.55);
      else if (z > z1) z = z1 + (z - z1) * 0.25;
      if (isCaudal) {
        const yc = (T + B) * 0.5, hh = Math.max(0.004, (T - B) * 0.5 + 0.004);
        const yN = Math.abs(y - yc) / hh;
        const lobe = smoothstep01(clamp((yN - 0.08) / 0.84));
        const notch = 1 - smoothstep01(clamp((yN - 0.02) / 0.28));
        y = yc + (y - yc) * (1 + 0.12 * lobe);
        if (z < z0 + 0.003) z += notch * 0.0062;
      }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
  });
  group.traverse((o) => {
    if (o.isMesh && o.material.transparent && o.material.map) {
      // AlphaTest cleanly discards quad corners so zero semi-transparent rectangular planes stick out!
      o.material.alphaTest = 0.16;
      o.material.opacity = Math.min(o.material.opacity ?? 1, 0.72);
      o.material.depthWrite = false;
      if (o.material.clearcoat !== undefined) o.material.clearcoat = Math.min(o.material.clearcoat, 0.45);
      o.material.roughness = Math.max(o.material.roughness ?? 0.30, 0.30);
      o.material.envMapIntensity = 0.75;
      o.material.color.setRGB(0.68, 0.62, 0.55);
      o.material.needsUpdate = true;
    }
  });
  // the top grid was measured with the fins spread: measure again, so garnish lies on the fish
  buildTopGrid(F);
}

/* A lid taken off a pot and put back: straight up first, clear of the rim and of whatever is
   inside, then across in an arc to where it rests, tipping only once it is clear. w: 1 on,
   0 off. Sets lid.position and lid.rotation; returns whether it is moving. */
function lidPath(lid, w, on, off, { lift = 0.08, arc = 0.12, tip = 0.35 } = {}) {
  const up = smooth(0, 0.25, 1 - w), across = smooth(0.25, 1, 1 - w);
  const p = on.clone().lerp(off, across);
  p.y = lerp(on.y, off.y, across) + lift * up * (1 - smooth(0.8, 1, across)) + arc * Math.sin(Math.PI * across);
  lid.position.copy(p);
  const tilt = Math.sin(Math.PI * across) * tip;
  lid.rotation.set(tilt * 0.4, 0, -tilt);
  return w > 0.001 && w < 0.999;
}

/* put a tool so that its local point `at` lands on world point `p`, turned by yaw */
function placeTool(tool, p, yaw, at, tilt = 0, roll = 0) {
  tool.rotation.set(tilt, yaw, roll, 'YXZ');
  const off = at.clone().applyEuler(tool.rotation);
  tool.position.copy(p).sub(off);
}

/* The lowest local point of a tool, measured once on its own geometry: what decides whether a
   carried tool would go through the board. Cheap after the first call. */
function toolDepth(tool) {
  if (tool.userData.depth) return tool.userData.depth;
  tool.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(tool.matrixWorld).invert();
  const v = V3();
  let lo = { y: 1e9, x: 0, z: 0 }, hi = { y: -1e9, x: 0, z: 0 };
  tool.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    if (!p) return;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      if (v.y < lo.y) lo = { y: v.y, x: v.x, z: v.z };
      if (v.y > hi.y) hi = { y: v.y, x: v.x, z: v.z };
    }
  });
  tool.userData.depth = { lo, hi };
  return tool.userData.depth;
}

/* The top of a lathed dish as a surface function: its well's height inside the rim, null
   outside it. `dish` is the group that carries the profile mesh. */
function plateSurface(dish, at) {
  let mesh = null;
  dish.traverse((o) => { if (o.isMesh && o.userData.prof && !mesh) mesh = o; });
  if (!mesh) return () => null;
  const prof = mesh.userData.prof;
  let k0 = 0; for (let i = 1; i < prof.length; i++) if (prof[i][0] > prof[k0][0]) k0 = i;
  const top = prof.slice(k0).sort((a, b) => a[0] - b[0]);
  const sx = mesh.scale.x * dish.scale.x, sz = mesh.scale.z * dish.scale.z, sy = mesh.scale.y * dish.scale.y;
  return (x, z) => {
    const r = Math.hypot((x - at.x) / sx, (z - at.z) / sz);
    if (r >= top[top.length - 1][0]) return null;
    for (let i = 1; i < top.length; i++) if (r <= top[i][0]) { const [r0, y0] = top[i - 1], [r1, y1] = top[i]; return at.y + lerp(y0, y1, (r - r0) / Math.max(1e-6, r1 - r0)) * sy; }
    return at.y + top[top.length - 1][1] * sy;
  };
}

/* The top of a board as a surface function: (x, z) → the board's top inside its footprint,
   null outside it. The board slab is `top` thick, its top at userData.top. */
function boardSurface(board) {
  const w = (board.userData.w || 0.4) * 0.5, d = (board.userData.d || 0.26) * 0.5;
  const at = board.position, top = board.position.y + (board.userData.top || 0.045);
  return (x, z) => (Math.abs(x - at.x) <= w + 0.004 && Math.abs(z - at.z) <= d + 0.004 ? top : null);
}

/* The points a tool is checked by: up to ~120 of its own vertices, in its local frame, cached.
   Sampled points (not one lowest corner) so a turn that brings another part lowest is caught. */
function toolPoints(tool) {
  if (tool.userData.clampPts) return tool.userData.clampPts;
  tool.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(tool.matrixWorld).invert();
  const all = [], v = V3();
  tool.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.noClip) return;
    const p = o.geometry.attributes.position;
    if (!p) return;
    const st = Math.max(1, Math.floor(p.count / 40));
    for (let i = 0; i < p.count; i += st) all.push(v.fromBufferAttribute(p, i).clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv));
  });
  tool.userData.clampPts = all;
  return all;
}
/* How far a hand on a handle must rise so none of its skin is under the surface: the hand's own
   skin in this grip, sampled once per grip and cached in the hand frame, put where the grip
   puts it this frame. */
const _kp = V3();
function knuckleLift(H, g, handle, m, surf) {
  if (!H.loaded || !H.samples) return 0;
  const key = `${handle.kind || 'grip'}:${handle.r.toFixed(4)}`;
  H.gripPts = H.gripPts || new Map();
  let pts = H.gripPts.get(key);
  if (!pts) {
    const prev = H.pose;
    const g0 = H.group.matrix.clone();
    H.apply(g.pose);
    pts = H.samples(6, true).filter((q, i) => i % 2 === 0);
    H.apply(prev);
    H.group.matrix.copy(g0);
    H.gripPts.set(key, pts);
  }
  let need = 0;
  for (const q of pts) {
    _kp.copy(q).applyMatrix4(m);
    const y = surf(_kp.x, _kp.z, _kp.y);
    if (y != null) need = Math.max(need, y + 0.0015 - _kp.y);
  }
  return need;
}
const _lp = V3();
function liftOverSurface(tool, surf, clear = 0.0006) {
  const pts = toolPoints(tool);
  if (!pts.length) return 0;
  tool.updateMatrixWorld(true);
  let need = 0;
  for (const q of pts) {
    _lp.copy(q).applyMatrix4(tool.matrixWorld);
    const y = surf(_lp.x, _lp.z);
    if (y != null) need = Math.max(need, y + clear - _lp.y);
  }
  if (need > 0) { tool.position.y += need; tool.updateMatrixWorld(true); }
  return need;
}

/* LIFT A TOOL OVER A SURFACE. A hand carrying a tool is clamped above the board already (the
   arm's own floor); the tool hangs below the hand, so it went through. Given the world height
   of the surface under the tool's footprint (`surf(x, z) → y or null`), raise the tool until
   its lowest point is `clear` above the highest surface under it — for a cutter the blade is
   meant to bite `clear` deeper, so pass a negative clearance for it. Returns the lift applied. */
function placeToolOver(tool, surf, clear = 0.0008) {
  if (!surf) return 0;
  return liftOverSurface(tool, surf, clear);
}

/* ------------------------------------------------------------------ kitchens */

/* Sculpted diagonal knife score on a whole fish flank (洁白饱满微张的蒜瓣鱼肉花刀口):
   two tapered fusiform pillows of plump cooked garlic-clove myomere flesh that gently part and
   swell as the fish steams/cooks, cradling a warm amber soy & collagen juice crease — NEVER a black trench! */
function garlicScoreCut(F, x0, slant = Math.tan(0.5), spanFrac = 0.58) {
  const g = new THREE.Group();
  g.userData.noClip = true;
  const n = 18;
  const pts = [];
  for (let j = 0; j <= n; j++) {
    const v = (j / n - 0.5) * spanFrac * F.w;
    const x = x0 + v * slant;
    const y = flankY(F, x, v);
    if (y != null) pts.push(V3(x, y, v));
  }
  if (pts.length < 4) return g;

  const seg = 32, rad = 10, ring = rad + 1;
  // Normal perpendicular to the diagonal cut in the horizontal flank plane
  const invLen = 1 / Math.hypot(1, slant);
  const nx = invLen, nz = -slant * invLen;

  const buildTaperedTube = (offsetSign, rxMax, ryMax, myoAmp = 0.14) => {
    const shifted = pts.map((p, idx) => {
      const u = idx / (pts.length - 1);
      const env = Math.sin(Math.PI * u);
      const off = offsetSign * rxMax * 0.92 * env;
      return V3(p.x + nx * off, p.y + (offsetSign === 0 ? 0.0001 : 0.00035 * env), p.z + nz * off);
    });
    const curve = new THREE.CatmullRomCurve3(shifted);
    const geo = new THREE.TubeGeometry(curve, seg, 1, rad, false);
    const pa = geo.attributes.position;
    const c = V3(), d = V3();
    for (let i = 0; i <= seg; i++) {
      const u = i / seg;
      curve.getPoint(u, c);
      // Taper cleanly to 0.08 at both incision tips + subtle garlic-clove myomere flake undulations
      const env = Math.pow(Math.sin(Math.PI * clamp(u * 0.96 + 0.02)), 0.85);
      const myo = 1 + myoAmp * Math.sin(u * Math.PI * 9.0);
      const w = rxMax * env * myo, th = ryMax * env * myo;
      for (let j = 0; j < ring; j++) {
        const k = i * ring + j;
        d.set(pa.getX(k) - c.x, pa.getY(k) - c.y, pa.getZ(k) - c.z);
        pa.setXYZ(k, c.x + d.x * w, c.y + d.y * th, c.z + d.z * w);
      }
    }
    geo.computeVertexNormals();
    return geo;
  };

  const makeScoreLipMat = () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xf4d2c6, roughness: 0.20, clearcoat: 0.92, clearcoatRoughness: 0.06,
      sheen: 0.52, sheenColor: new THREE.Color(0xfffcf6),
      transparent: true, opacity: 0, depthWrite: true
    });
    applyCustomMap(m, 'map', PACK_K_MAPS.cookCrossSectionWhite, { repeat: [3.2, 1.4], srgb: true });
    applyCustomMap(m, 'bumpMap', PACK_K_MAPS.cookCrossSectionWhite, {
      repeat: [3.2, 1.4],
      srgb: false,
      onApply: (mt) => { mt.bumpScale = 0.0007; }
    });
    return m;
  };
  const creaseMat = new THREE.MeshPhysicalMaterial({
    color: 0xdca48e, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.02,
    transparent: true, opacity: 0, depthWrite: false
  });

  const lipR = clamp(F.len * 0.0062, 0.0016, 0.0032);
  const lipA = new THREE.Mesh(buildTaperedTube(-1, lipR, lipR * 0.78, 0.18), makeScoreLipMat());
  const lipB = new THREE.Mesh(buildTaperedTube(1, lipR, lipR * 0.78, 0.18), makeScoreLipMat());
  const crease = new THREE.Mesh(buildTaperedTube(0, lipR * 0.48, lipR * 0.28, 0.04), creaseMat);
  // Crease draws FIRST (3), plump snow-white garlic-clove myomere lips draw ON TOP (4)!
  crease.renderOrder = 3;
  lipA.renderOrder = lipB.renderOrder = 4;
  lipA.userData.noClip = lipB.userData.noClip = crease.userData.noClip = true;
  g.add(crease, lipA, lipB);

  const rawCol = new THREE.Color(0xf4cfc2);
  const steamCol = new THREE.Color(0xfffcf6);
  const toastCol = new THREE.Color(0xf0ba66);
  const rawCrease = new THREE.Color(0xd89882);
  const steamCrease = new THREE.Color(0xdeb474);
  const soyCrease = new THREE.Color(0xb8681c);

  g.userData.updateScore = (reveal, open = 0, soyAmt = 0, toast = 0) => {
    const rev = clamp(reveal);
    const op = clamp(open);
    const sy = clamp(soyAmt);
    const ts = clamp(toast);
    for (const m of [crease, lipA, lipB]) {
      const ix = m.geometry.index;
      if (ix) m.geometry.setDrawRange(0, Math.floor((ix.count * clamp(rev * 1.05)) / 6) * 6);
    }
    // Gently part the two plump snow-white garlic-clove myomere lips along the flank skin
    // (NEVER scale lipA/lipB/crease around F.pivot origin, or y=flankY multiplies up into the air!)
    const partDist = op * lipR * 0.68;
    const liftProud = op * 0.0006;
    lipA.position.set(-nx * partDist, liftProud, -nz * partDist);
    lipB.position.set(nx * partDist, liftProud, nz * partDist);
    crease.position.set(0, op * 0.0002, 0);

    for (const lm of [lipA.material, lipB.material]) {
      lm.opacity = Math.min(1, rev * 1.4) * (0.85 + 0.15 * Math.max(op, ts));
      lm.depthWrite = rev > 0.35;
      lm.color.copy(rawCol).lerp(steamCol, op).lerp(toastCol, ts * 0.85);
      lm.roughness = lerp(0.22, sy > 0.1 ? 0.12 : 0.18, Math.max(op, sy));
      lm.clearcoat = lerp(0.88, 0.96, sy);
    }
    creaseMat.opacity = Math.min(1, rev * 1.3) * lerp(0.35, 0.78, Math.max(op * 0.6, sy, ts * 0.65));
    creaseMat.color.copy(rawCrease).lerp(steamCrease, op).lerp(soyCrease, Math.max(sy, ts * 0.65));
  };
  return g;
}

/* 凤凰四季 — a restrained Cantonese pass: dark stone, a two-tier bamboo steamer, a wok
   ticking over behind, ginger and scallion cut fine. Score, dress, plate, steam, reveal. */
function kitchenSiji(L, FI) {
  const FW = (FI && FI.w) || L * 0.26, FH = (FI && FI.h) || L * 0.16;   // across the board, and thick
  const root = new THREE.Group();
  root.add(buildRoom('siji', () => sizedMat('stone', 2.4, 1.1)).group);

  const board = cuttingBoard(L); board.position.set(-0.16, 0, 0.1); root.add(board);
  const bt = board.userData.top;
  const s = Math.max(1, (L * 1.3) / 0.4);
  const stG = G(0.44, 0, -0.18); stG.scale.setScalar(s);
  add(stG, new THREE.CylinderGeometry(0.215, 0.215, 0.006, 40), mat('blackSteel'), 0, 0.003, 0);     // the steaming pan's rim under it
  /* A Cantonese kitchen steams a whole fish on a plate that stands inside the steamer: the
     plate is wider than the bamboo's inner wall, so the steamer here is a size larger than the
     plate's short side and its wall stands clear of the glaze. The lid follows. */
  const stR = 0.215;
  const t1 = steamer(stR, 0.075); t1.position.y = 0.006; stG.add(t1);
  const t2 = steamer(stR, 0.07); t2.position.y = 0.084; stG.add(t2);
  root.add(stG);
  const lid = steamerLid(stR + 0.005); lid.scale.setScalar(s); root.add(lid);
  /* the lid is set down on the counter to the right, clear of the steamer's pan and of the
     plate's path (it lay half over the steaming pan before) */
  const lidOn = V3(0.44, (0.084 + 0.07 + 0.001) * s, -0.18), lidOff = V3(1.02, 0.0, 0.32);
  const floorY = (0.084 + 0.016) * s;
  // the upper steamer's top hoop: what a plate has to clear on its way onto the slats
  const rimH = (0.084 + 0.07) * s;
  /* the plate: an oval long enough for the fish, and narrow enough across to sit inside the
     steamer's wall with a few millimetres to spare */
  const plR = 0.16;
  const ox = Math.max(1, (L * 1.12) / (plR * 2 * 0.95));
  const pFit = Math.min(1, (stR * 0.93) / plR);
  const pl = plate(plR); pl.scale.set(ox * pFit, 1, pFit); root.add(pl);
  pl.traverse((o) => { if (o.isMesh) o.material = mat('porcelain'); });
  const plateRest = V3(0.3, 0, 0.38), plateIn = V3(0.44, floorY, -0.18);
  // a wok ticking over on a ring behind, with a slick of oil and a soft laminar gas flame
  const ring = gasRing(0.24); ring.position.set(-0.62, 0.02, -0.34); root.add(ring);
  const bgFlame = laminarGasFlame(root, -0.62, -0.34, 0.068, { y: 0.042, withCap: false });
  const wk = wok(0.2); wk.position.set(-0.62, 0.07, -0.34); root.add(wk);
  const wokOil = liquid(0.07, { color: 0xa86e18, opacity: 0.78, env: 0.65 }); wokOil.position.set(-0.62, 0.078, -0.34); root.add(wokOil);
  // knife, steel, towel, the dish of slivers, the fish slice
  const knife = chefKnife(); root.add(knife);
  // the knife waits in front of the board, clear of it, blade toward the right
  const knifeRest = V3(-0.5, 0.0088, 0.34);
  const steelT = honingSteel(); steelT.position.set(-0.6, 0.012, 0.2); steelT.rotation.set(0, 0.3, Math.PI / 2 - 0.02); root.add(steelT);
  const tw = towel(0.2, 0.26); tw.position.set(0.12, 0, -0.32); tw.rotation.y = 0.2; root.add(tw);
  const DISH = V3(-0.3, 0, 0.42);
  const dish = plate(0.07); dish.position.copy(DISH); root.add(dish);
  const sp = spatula(); sp.scale.setScalar(clamp(L / 0.34, 0.85, 1.7)); root.add(sp);
  const spRest = V3(0.5, 0.012, 0.62);
  // Warm luminous Cantonese seasoned soy (`cook_liquid_amber_steamed_soy_scallion_oil_uv_slimshi.jpg`) that runs out under the steamed fish
  const soy = liquid(0.13, { color: 0x7a3a10, opacity: 0.9, rough: 0.018, ripple: 0.05, env: 0.85, depth: 0.003, meniscus: 0.0015 }); soy.scale.set(ox * 0.9, 1, 1); soy.visible = false; root.add(soy);
  applyCustomMap(soy.material, 'map', PACK_K_MAPS.cookLiquidAmberSoy, {
    repeat: [1.5, 1.5],
    srgb: true,
    onApply: (mt) => { mt.color.setHex(0xf8ead8); mt.opacity = 0.93; }
  });
  const soyBeads = new THREE.Group(); soyBeads.visible = false; root.add(soyBeads);
  {
    const om = new THREE.MeshPhysicalMaterial({ color: 0xd8a040, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.75, alphaMap: softEdgeTex(), depthWrite: false });
    for (let i = 0; i < 70; i++) {
      const a = rand(0, 6.283), r = Math.sqrt(rand(0.3, 1)) * 0.9;
      const b = new THREE.Mesh(new THREE.CircleGeometry(rand(0.0014, 0.0044), 16), om);
      b.rotation.x = -Math.PI / 2; b.userData.o = [Math.cos(a) * r * 0.13 * ox * 0.9, Math.sin(a) * r * 0.13];
      b.userData.t0 = 17.5 + Math.random() * 0.6;
      soyBeads.add(b);
    }
  }

  const st = {
    look: 'siji', group: root, duration: 18.4,
    keys: [
      // an establishing frame of the whole pass, then the lens falls in on the board
      { t: 0.0, at: [0.1, 0.1, 0.0], az: -16, el: 46, d: 1.9, fov: 40 },
      { t: 1.6, at: [-0.16, 0.05, 0.1], az: -4, el: 48, d: 0.6, fov: 32 },
      { t: 4.4, at: [-0.15, 0.05, 0.1], az: 8, el: 40, d: 0.56, fov: 32 },
      { t: 6.6, at: [0.04, 0.05, 0.22], az: 10, el: 36, d: 0.74, fov: 33 },
      { t: 8.6, at: [0.38, 0.1, -0.04], az: 16, el: 32, d: 0.8, fov: 33 },
      { t: 10.8, at: [0.44, 0.2, -0.18], az: 22, el: 18, d: 0.74, fov: 32 },
      { t: 14.0, at: [0.44, 0.22, -0.18], az: 30, el: 14, d: 0.6, fov: 31 },
      { t: 15.4, at: [0.42, 0.14, -0.12], az: 18, el: 36, d: 0.66, fov: 32 },
      { t: 17.0, at: [0.3, 0.04, 0.36], az: 6, el: 32, d: 0.6, fov: 31 },
      // the hero: down to the level of the dish and in, drifting round it
      { t: 19.4, at: [0.3, 0.035, 0.37], az: -8, el: 20, d: 0.46, fov: 30 },
      { t: 27.0, at: [0.3, 0.035, 0.37], az: 10, el: 15, d: 0.42, fov: 30 }
    ],
    focus(t) { return t < 6.0 ? V3(-0.16, bt + 0.03, 0.1) : t < 7.8 ? V3(0.1, 0.04, 0.26) : t < 15.6 ? V3(0.44, 0.16 * s, -0.18) : V3(0.3, 0.04, 0.38); },
    init(F) {
      const h = F.h;
      /* A whole fish on a plate lies on its flank with its fins laid flat on the glaze, not
         standing out from the body over the edge of the dish. Fold them before the score cuts
         are laid, so the cuts and the garnish are measured on the body as it will rest. */
      st.restY = layFinsOnDish(F, pl, 0.5);
      F.pivot.position.set(-0.16, bt + h / 2, 0.1);
      // Three diagonal garlic-clove scores (洁白饱满微张的蒜瓣鱼肉花刀口), parented to F.pivot
      st.cuts = [];
      const cutX = [-0.17, -0.02, 0.13].map((k) => k * L);
      const SL = Math.tan(0.5);
      cutX.forEach((x0) => {
        const g = garlicScoreCut(F, x0, SL);
        F.pivot.add(g);
        st.cuts.push(g);
      });
      st.cutX = cutX;
      // slivers wait in the dish, then are laid along the scores
      st.slivers = [];
      for (let i = 0; i < 14; i++) {
        const sl = i < 9 ? scallionSliver(0.045) : gingerSliver(0.035);
        F.pivot.add(sl);
        const homeW = V3(DISH.x + rand(-0.035, 0.035), 0.009 + rand(0, 0.004), DISH.z + rand(-0.03, 0.03));
        const ci = i % 3;
        const v = rand(-0.12, 0.12) * F.w;
        const tx = cutX[ci] + v * SL + rand(-0.02, 0.02);
        const ty = flankY(F, tx, v);
        const target = V3(tx, (ty == null ? h / 2 : ty) + 0.0014, v);
        sl.userData = { homeW, target, ry: rand(0, 6.28), ty: rand(-0.35, 0.35), t0: 4.8 + i * 0.07 };
        st.slivers.push(sl);
      }
      knife.position.copy(knifeRest); knife.quaternion.copy(qOf(-Math.PI / 2, 0, 0));
      knife.userData.cut = 0.014;
      sp.position.copy(spRest); sp.rotation.set(0, -Math.PI / 2 - 0.2, 0);
      lid.position.copy(lidOn); pl.position.copy(plateRest);
      poseCookFish(F, 0, 'steamer');
      // the plate's top as it rests in the steamer, for the carry's height
      st.plateTop = 0.03 * 1;
    },
    anim(t, dt, X) {
      const F = X.F, h = F.h;
      /* ---- plate: rests, rises over the steamer's rim, sinks onto the rack, comes back out.
         The plate is wider than the steamer, so it cannot slide in sideways: it is carried up
         above the rim, in over the rim's circle, and lowered straight down onto the slats —
         and out the same way, lifted clear of the rim before it travels. */
      const pIn = kf(t, [[0, 0], [8.0, 0], [9.4, 1]]), pOut = kf(t, [[0, 0], [15.6, 0], [17.0, 1]]);
      /* Three moves each way, overlapping a little so the path is one smooth curve: lifted
         straight up off the counter to above the rim, carried across over the steamer's mouth,
         lowered straight down onto the slats. Out is the same in reverse. */
      const yTop = rimH + 0.022;
      const upIn = smooth(8.0, 8.4, t), acIn = smooth(8.25, 8.85, t), dnIn = smooth(8.75, 9.4, t);
      const upOut = smooth(15.6, 16.0, t), acOut = smooth(15.85, 16.45, t), dnOut = smooth(16.35, 17.0, t);
      const pp = V3();
      pp.x = lerp(lerp(plateRest.x, plateIn.x, acIn), plateRest.x, acOut);
      pp.z = lerp(lerp(plateRest.z, plateIn.z, acIn), plateRest.z, acOut);
      let py = lerp(plateRest.y, yTop, upIn);
      py = lerp(py, plateIn.y, dnIn);
      py = lerp(py, yTop, upOut);
      py = lerp(py, plateRest.y, dnOut);
      pp.y = py;
      const carryIn = bump(acIn), carryOut = bump(acOut);
      pl.position.copy(pp);
      pl.rotation.z = (carryIn - carryOut) * 0.015;
      // ---- fish: on the board, then on the plate
      const toPlate = kf(t, [[0, 0], [6.4, 0], [7.6, 1]]);
      const boardP = V3(-0.16, bt + h / 2, 0.1);
      // on the plate: as high as its well and rim need it to be, not by a guess
      const onPlate = V3(pp.x, pp.y + st.restY, pp.z);
      F.pivot.position.lerpVectors(boardP, onPlate, toPlate);
      /* the slice is flat and the plate's well is dished: while the blade is still under it the
         fish rides on the blade, a little over the glaze; it settles once the blade is out */
      F.pivot.position.y += 0.018 * smooth(6.9, 7.6, t) * (1 - smooth(7.86, 8.0, t));
      // lifted on the fish slice (head end) and by the tail: up clear of the board, across, down
      // the slice lifts it a few millimetres as it slides under, then it is carried over and down
      F.pivot.position.y += bump(toPlate) * 0.07 + smooth(6.05, 6.45, t) * (1 - toPlate) * 0.004;
      F.pivot.rotation.set(0, 0, pl.rotation.z);
      poseCookFish(F, smooth(6.5, 17.6, t), 'steamer');
      // ---- knife: three clean scores, drawn toward the cook
      const w = kf(t, [[0, 0], [1.2, 0], [1.75, 1], [4.3, 1], [4.85, 0]]);
      const tc = t - 1.75;
      const i = clamp(Math.floor(tc / 0.85), 0, 2);
      const u = clamp((tc - i * 0.85) / 0.85);
      const down = smooth(0.12, 0.38, u) * (1 - smooth(0.72, 0.92, u));
      const pull = smooth(0.25, 0.8, u) * (1 - smooth(0.86, 1.0, u));
      const xNext = i < 2 ? st.cutX[i + 1] : st.cutX[i];
      const cx = boardP.x + lerp(st.cutX[i], xNext, smooth(0.86, 1.0, u));
      const yaw = Math.PI / 2 + 0.5;
      const D = V3(Math.cos(yaw), 0, -Math.sin(yaw));
      /* The blade rides the flank: its edge dips just through the skin at the score and the
         knife is drawn back along the fish's curve, the tip kept above the board by the curve
         itself, so a 20 cm blade cannot cut into a 4.5 cm block. The cut is 12 mm deep at the
         most — a score, not a fillet. */
      const fy = F.top ? F.top(st.cutX[i], 0) : null;
      const contact = V3(cx, boardP.y + (fy != null ? fy : 0) + 0.02 * (1 - down) - 0.0035 * down, boardP.z);
      const kCut = contact.clone().sub(D.clone().multiplyScalar(0.04 + 0.075 * pull));
      // the blade is angled nose-down and rides the flank: lift it as it draws back so its heel
      // never dips into the board behind the score
      kCut.y += 0.010 * pull + 0.004;
      knife.position.lerpVectors(knifeRest, kCut, w);
      knife.position.y += bump(w) * 0.05 * (w < 1 ? 1 : 0);
      /* the blade nearly level, its edge drawn through the skin; slight nose-up so the heel
         clears the flank behind the score as the knife comes back */
      qOf(-Math.PI / 2, 0, 0, _q1); qOf(0, yaw, 0.05, _q2);
      knife.quaternion.copy(_q1).slerp(_q2, w);
      // the edge never below the board: clampTools holds every tool over the station's tops
      st.cuts.forEach((g, k) => {
        const a = smooth(1.75 + k * 0.85 + 0.25, 1.75 + k * 0.85 + 0.72, t);
        const open = kf(t, [[0, 0], [10.6, 0], [14.0, 1]]);
        const soyPool = smooth(16.8, 17.8, t);
        if (g.userData.updateScore) g.userData.updateScore(a, open, soyPool, 0);
      });
      bgFlame.userData.tick(t, 0.75);
      // ---- slivers into the scores
      for (const sl of st.slivers) {
        const d = sl.userData;
        const e = smooth(d.t0, d.t0 + 0.75, t);
        const homeL = d.homeW.clone().sub(boardP);
        sl.position.lerpVectors(homeL, d.target, e);
        sl.position.y += bump(e) * 0.09;
        sl.rotation.set(bump(e) * 0.8 * (1 - e), lerp(d.ry, 0.46 + d.ty * 0.25, e), 0);
        sl.visible = t < 16.85;
      }
      // ---- the fish slice goes in under the head half from the belly side, across the fish;
      // its neck rises away from the fish, toward the cook. The blade lies on the board, its
      // leading edge just under the fish's lowest point: it slides under, it does not pierce.
      /* first down to the board beside the fish, then slid flat under it: the slide only
         starts once the blade is on the wood */
      const spw = kf(t, [[0, 0], [5.65, 0], [6.05, 1], [7.86, 1], [8.25, 0]]);
      // and drawn out the same way once the fish is down: flat out from under it, then away
      const slideIn = smooth(6.05, 6.45, t) * (1 - smooth(7.45, 7.86, t));
      // the whole blade's length: in, it reaches under the far side; out, its tip is clear
      const reach = (sp.userData.bladeLen || 0.13) * sp.scale.x + 0.012;
      /* the slice goes in under the body from the belly side: its flat rides on the board, a
         hair above it, and the fish is lifted on it and carried */
      const bladeRoot = F.pivot.localToWorld(V3(-0.18 * L, (bt + 0.0012) - boardP.y, F.w * 0.5 + 0.012 + (1 - slideIn) * reach));
      sp.rotation.set(0, Math.PI, 0);
      sp.position.lerpVectors(spRest, bladeRoot, spw);
      /* on its way in and out it travels in an arc that clears the fish: up over it, never
         through it, whichever side of the move it is on */
      sp.position.y += bump(spw) * (0.05 + F.h) * (spw < 1 ? 1 : 0);
      // and, where it lies on the board or the plate, held above them rather than through
      if (spw > 0.001) {
        const bs = boardSurface(board), ps = plateSurface(pl, pp);
        placeToolOver(sp, (x, z) => { const a = bs(x, z), b = ps(x, z); if (a == null) return b; if (b == null) return a; return Math.max(a, b); }, 0.0012);
      }
      // ---- lid: off before the plate goes in, on to steam, off for the reveal
      const lw = kf(t, [[0, 1], [7.0, 1], [7.9, 0], [9.6, 0], [10.4, 1], [14.6, 1], [15.5, 0]]);
      const moving = lidPath(lid, lw, lidOn, lidOff, { lift: 0.1 * s, arc: 0.1 * s });
      /* while the lid is off-centre over the steamer its rim stays above the top hoop and the
         fish: it comes down onto the steamer only once it is over it */
      if (moving) {
        const dxz = Math.hypot(lid.position.x - lidOn.x, lid.position.z - lidOn.z);
        const over = dxz < (0.22 * s + 0.33);
        if (over) {
          const fishTop = F.pivot.position.y + h * 0.62;
          const clearY = Math.max(lidOn.y, fishTop - 0.03 * s) + 0.02;
          const k = smooth(0.0, 0.06, dxz);
          lid.position.y = Math.max(lid.position.y, lerp(lidOn.y, clearY, k));
        }
      }
      // ---- steam: a column from the lid, leaks round the rim; a burst when it lifts
      if (t > 10.2 && t < 14.7) {
        const k = smooth(10.2, 11.6, t);
        if (Math.random() < dt * 46 * k) X.steam.emit(lidOn.x + rand(-0.03, 0.03), lidOn.y + 0.07 * s, lidOn.z + rand(-0.03, 0.03), { size: 0.06, life: 3.2, drift: 0.025, alpha: 0.42, rise: 1.2 });
        if (Math.random() < dt * 30 * k) {
          const a = Math.random() * 6.284, rr = 0.205 * s;
          X.steam.emit(lidOn.x + Math.cos(a) * rr, lidOn.y + 0.004, lidOn.z + Math.sin(a) * rr, { size: 0.045, life: 2.4, drift: 0.04, alpha: 0.3, rise: 0.9 });
        }
      }
      // the lid comes off: the steam that was under it rolls out and up, thinning fast
      if (t > 14.6 && t < 16.4) {
        const k = 1 - smooth(14.8, 16.2, t);
        for (let n = 0; n < 2; n++) if (Math.random() < dt * 26 * k) X.steam.emit(plateIn.x + rand(-0.16, 0.16) * s, floorY + 0.03, plateIn.z + rand(-0.14, 0.14) * s, { size: 0.07, life: 2.2, drift: 0.06, alpha: 0.3, rise: 1.5 });
      }
      // ---- the plate comes out: soy runs out round the fish, hot oil hisses over it
      /* The sauce is what a Cantonese cook spoons round a steamed fish: a pool of seasoned soy
         that runs off the fish onto the plate, the oil that went over the top standing on it in
         amber beads, a film of it on the glaze. It starts pooled at the fish and spreads out. */
      const sIn = smooth(16.8, 17.9, t);
      soy.visible = t > 16.8;
      soy.position.set(pp.x, pp.y + 0.0122, pp.z);
      soy.scale.set(Math.max(0.001, sIn), 1, Math.max(0.001, sIn));
      soy.scale.x *= ox * 0.92; soy.scale.z *= 1.0;
      soy.userData.flow(dt, 0.4);
      soyBeads.visible = t > 17.5;
      soyBeads.children.forEach((b) => { b.visible = t > b.userData.t0; b.position.set(pp.x + b.userData.o[0] * sIn, pp.y + 0.0136, pp.z + b.userData.o[1] * sIn); });
      if (t > 17.2 && t < 18.2) {
        if (Math.random() < dt * 30) X.drips.spawn(pp.x + rand(-0.1, 0.1) * ox, pp.y + 0.16, pp.z + rand(-0.04, 0.04), 0.004, { floor: pp.y + 0.03 });
        if (Math.random() < dt * 16) X.steam.emit(pp.x + rand(-0.12, 0.12) * ox, pp.y + 0.035, pp.z + rand(-0.04, 0.04), { size: 0.06, life: 2.6, drift: 0.035, alpha: 0.18, rise: 0.95 });
      }
      wokOil.userData.flow(dt, 1.4);
      if (Math.random() < dt * 4) X.steam.emit(-0.62 + rand(-0.05, 0.05), 0.1, -0.34, { size: 0.05, life: 3, drift: 0.02, alpha: 0.16 });
      // ---- water still runs off the fish until it is plated
      if (t < 6.4 && Math.random() < dt * 8) X.drips.spawn(F.pivot.position.x + rand(-0.3, 0.3) * L, F.pivot.position.y - h * 0.3, F.pivot.position.z + F.w * 0.45, 0.004, { floor: bt });
      // ---- the fish steams pale, then glistens under the oil
      F.CU.steam.value = kf(t, [[0, 0], [10.6, 0], [14.4, 0.85]]);
      cookFish(F, kf(t, [[0, 0], [10.6, 0], [14.4, 0.1]]), 0xf2ebdc, smooth(17.2, 18.0, t));
      // beads of clear juice stand on the skin once it is out of the steamer
      if (!st.juice && F.top) {
        st.juice = new THREE.Group();
        const jm = new THREE.MeshPhysicalMaterial({ color: 0xfff6e0, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02, transmission: 0.85, thickness: 0.002, ior: 1.34, transparent: true });
        for (let k2 = 0; k2 < 40; k2++) {
          const x = rand(-0.36, 0.3) * L, z = rand(-0.3, 0.3) * F.w;
          const y = F.top(x, z);
          if (y == null) continue;
          const r = rand(0.0012, 0.0034);
          const b = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), jm);
          b.scale.set(r, r * 0.5, r * rand(0.8, 1.4)); b.position.set(x, y - r * 0.05, z);
          st.juice.add(b);
        }
        /* the finish: scallion, ginger and red chilli cut to threads, laid along the spine in a
           loose band over the scores — each thread follows the flank it lies on (threadOnFish),
           a couple of them loose on the plate beside the fish, as they fall */
        st.heap = new THREE.Group();
        for (const th of shredBand(F, { n: 44, t0: 16.9 })) {
          th.userData.from = th.position.clone();
          st.heap.add(th);
        }
        // a few shreds dropped on the plate itself, at the rim of the sauce
        const plateShred = (kind, x, z) => {
          const len = rand(0.024, 0.04);
          const g2 = thread(len, kind === 'chilli' ? 0.00065 : 0.0007, kind);
          g2.userData.to = V3(pp.x + x * ox, pp.y + 0.0128, pp.z + z);
          g2.userData.t0 = 17.0 + Math.random() * 0.4;
          g2.userData.ry = rand(0, 6.28);
          st.heap.add(g2);
        };
        plateShred('herb', rand(0.04, 0.1), rand(0.08, 0.12));
        plateShred('chilli', rand(-0.12, -0.04), rand(0.09, 0.13));
        plateShred('herb', rand(0.1, 0.15), rand(-0.1, -0.05));
        F.pivot.add(st.juice, st.heap);
        st.heapWorld = st.heap;
      }
      if (st.juice) st.juice.visible = t > 15.6;
      if (st.heap) {
        st.heap.visible = t > 16.9;
        for (const th of st.heap.children) {
          const e = smooth(th.userData.t0, th.userData.t0 + 0.32, t);
          if (th.userData.to) {
            // a shred falling to the plate: it drops, turns, and settles flat
            th.visible = t > th.userData.t0 - 0.3;
            th.position.copy(th.userData.to); th.position.y += (1 - e) * 0.05;
            th.rotation.set(0, th.userData.ry, 0);
          } else {
            // a shred laid on the fish: it comes down from the fingers square onto the skin
            th.visible = e > 0.02;
            th.position.y = (1 - e) * 0.04;
          }
        }
      }

      /* ---------------- the cook's hands ---------------- */
      X.hands.tool('R', knife, w);
      // the off hand holds the fish down, moving along ahead of each cut
      if (w > 0.05 && toPlate < 0.1) X.hands.onFish('L', F, clamp(st.cutX[i] / L - 0.24, -0.42, 0.3), 0.1, Math.PI - 0.15, w, bt);
      // laying the slivers: the hand picks one up and sets it in a score
      let slW = 0, slP = null;
      for (const sl of st.slivers) {
        const d = sl.userData;
        if (t > d.t0 - 0.25 && t < d.t0 + 0.95) {
          slW = kf(t, [[d.t0 - 0.25, 0], [d.t0 - 0.05, 1], [d.t0 + 0.72, 1], [d.t0 + 0.95, 0]]);
          slP = sl.getWorldPosition(V3()).add(V3(0, 0.004, 0));
        }
      }
      if (slP && w < 0.05) X.hands.pinch('L', slP, Math.PI - 0.35, slW);
      // the spatula carries the fish; the lid comes off and goes on with the other hand
      X.hands.tool('R', sp, spw);
      const lidMove = moving ? 1 : 0;
      X.hands.tool('L', lid, lidMove * (slW > 0.05 ? 0 : 1));
      // the plate goes in and comes out held by its near rim, a hand either side of the fish's
      // middle: the thumbs on the glaze, the fingers under the rim, clear of the fish
      const plMove = Math.max(kf(t, [[7.85, 0], [8.05, 1], [9.25, 1], [9.5, 0]]), kf(t, [[15.4, 0], [15.6, 1], [16.85, 1], [17.1, 0]]));
      if (plMove > 0.02) {
        const rz = pl.userData.r + 0.004;
        X.hands.pinch('R', V3(pp.x + 0.09, pp.y + 0.034, pp.z + rz), Math.PI - 0.15, plMove * 1.4);
        if (lidMove < 0.05) X.hands.pinch('L', V3(pp.x - 0.09, pp.y + 0.034, pp.z + rz), Math.PI + 0.15, plMove * 1.4);
      }
      // the tail held while the slice carries the head half
      /* the tail held between thumb and finger at the narrow of the peduncle, the hand above
         and beyond it, so the curled fingers hang past the tail and not into the body */
      const tailHold = kf(t, [[0, 0], [5.9, 0], [6.3, 1], [7.6, 1], [7.9, 0]]);
      if (tailHold > 0.01) {
        // fingers pointing down onto the tail, the back of the hand to the cook
        const tx = 0.47 * L, ty = F.top ? F.top(tx, 0) : null;
        X.hands.pinch('L', F.pivot.localToWorld(V3(tx, (ty != null ? ty : h * 0.2) + 0.008, 0)), Math.PI - 0.25, tailHold, V3(-0.3, 0.1, 0.95).normalize());
      }
    }
  };
  return st;
}

/* 嘉华小吃 — the fryer at the mouth of an alley: a battered gas ring, a shallow pan of oil,
   a wire rack, a sheet of paper. Spice, fry, turn once, drain, wrap. */
function kitchenJiahua(L, FI) {
  const FW = (FI && FI.w) || L * 0.26, FH = (FI && FI.h) || L * 0.16;   // across the board, and thick
  const root = new THREE.Group();
  root.add(buildRoom('jiahua').group);

  const trayM = sizedMat('steel', 4, 3); trayM.normalScale.set(0.12, 0.12);
  const tray = add(root, new RoundedBoxGeometry(Math.max(0.42, L * 1.15), 0.014, 0.28, 2, 0.006), trayM, -0.44, 0.007, 0.14);
  void tray;
  const pr = Math.max(0.2, L * 0.66);
  const PAN = V3(0.14, 0, -0.1);
  const ring = gasRing(0.26); ring.position.set(PAN.x, 0.004, PAN.z); root.add(ring);
  const hose = tube([V3(PAN.x + 0.2, 0.01, PAN.z - 0.2), V3(PAN.x + 0.42, 0.012, PAN.z - 0.3), V3(PAN.x + 0.7, 0.01, PAN.z - 0.18)], 0.008, 'rubber', 16, 8);
  root.add(hose);
  // deep enough that the fish lies in the oil, not on the iron: it fries afloat
  const pan = oilPan(pr, 0.07); pan.position.set(PAN.x, 0.056, PAN.z); root.add(pan);
  const panFloor = 0.056 + 0.012;
  const oilY = panFloor + 0.045;
  const oil = liquid(pr * 0.95, { color: 0xa66e16, opacity: 0.48, rough: 0.02, ripple: 0.18, env: 0.7 }); oil.position.set(PAN.x, oilY, PAN.z); root.add(oil);
  // Multi-crown laminar gas burner flame under the oil pan (zero hard polygon cones!)
  const flames = laminarGasFlame(root, PAN.x, PAN.z, 0.105, { y: 0.026 });
  const bubbles = new Bubbles(root, 140, { r: pr * 0.92, x: PAN.x, y: oilY, z: PAN.z, color: 0xf6d690, size: 0.0035, opacity: 0.5 });
  const RACK = V3(0.56, 0, 0.18);
  const rack = wireRack(Math.max(0.3, L * 1.05), 0.2); rack.position.copy(RACK); root.add(rack);
  const shaker = (() => {
    const g = new THREE.Group();
    const R0 = 0.021;
    add(g, new THREE.CylinderGeometry(R0, R0 * 1.06, 0.072, 20), mat('steel'), 0, 0.036, 0);
    // the shoulder and the perforated cap
    add(g, new THREE.CylinderGeometry(R0 * 0.72, R0, 0.012, 20), mat('steel'), 0, 0.078, 0);
    const cap = add(g, new THREE.CylinderGeometry(R0 * 0.74, R0 * 0.74, 0.014, 20), mat('steelDark'), 0, 0.09, 0);
    cap.material = mat('steelDark');
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      add(g, new THREE.CylinderGeometry(0.0012, 0.0012, 0.003, 6), mat('blackSteel'), Math.cos(a) * R0 * 0.38, 0.0975, Math.sin(a) * R0 * 0.38);
    }
    const lbl = add(g, new THREE.CylinderGeometry(R0 * 1.02, R0 * 1.06, 0.034, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x9c2f1c, roughness: 0.65 }), 0, 0.032, 0);
    void lbl;
    // held round the shoulder, the thumb up the side: the back of the hand faces away from the cook
    g.userData.handle = { c: V3(0, 0.052, 0), axis: V3(0, 1, 0), up: V3(0, 0, -1), r: R0 * 1.04, kind: 'wide' };
    return g;
  })();
  root.add(shaker);
  const shRest = V3(-0.2, 0, -0.22);
  // a wide, shallow spider: it has to get under a fish lying in a few centimetres of oil
  const sk = spider(L * 0.5, FW * 0.74, 0.012); root.add(sk);
  const skRest = V3(0.5, 0.014, -0.14);
  const SHEET = V3(0.24, 0.002, 0.34);
  const sheetLen = L * 0.5;
  const sleeve = paperSleeve(sheetLen, 0.03); root.add(sleeve); sleeve.visible = false;
  const sheetY = 0.004;
  const clip = woodenClip(); clip.scale.setScalar(0.9); root.add(clip); clip.visible = false;
  const spice = new Drips(root, 160, { color: 0x9a3a16, size: 0.0035, opacity: 1, grav: 4 });

  const st = {
    look: 'jiahua', group: root, duration: 16.4, extraFx: [spice], tickers: [bubbles],
    keys: [
      { t: 0.0, at: [-0.1, 0.12, 0.0], az: -22, el: 44, d: 1.8, fov: 40 },
      { t: 1.2, at: [-0.42, 0.05, 0.12], az: -4, el: 34, d: 0.58, fov: 32 },
      { t: 3.0, at: [-0.12, 0.08, 0.02], az: 6, el: 38, d: 0.84, fov: 33 },
      { t: 4.8, at: [0.14, 0.09, -0.1], az: 10, el: 30, d: 0.7, fov: 32 },
      { t: 7.6, at: [0.14, 0.09, -0.1], az: 18, el: 20, d: 0.56, fov: 30 },
      { t: 9.6, at: [0.14, 0.09, -0.1], az: 6, el: 34, d: 0.62, fov: 31 },
      { t: 11.2, at: [0.4, 0.06, 0.12], az: 14, el: 34, d: 0.78, fov: 32 },
      { t: 13.0, at: [0.24, 0.05, 0.34], az: 4, el: 38, d: 0.74, fov: 32 },
      { t: 15.6, at: [0.24, 0.04, 0.34], az: -12, el: 30, d: 0.6, fov: 31 },
      { t: 23.0, at: [0.24, 0.04, 0.34], az: 8, el: 25, d: 0.56, fov: 31 }
    ],
    focus(t) { return t < 3.0 ? V3(-0.44, 0.04, 0.14) : t < 10.4 ? V3(PAN.x, oilY, PAN.z) : t < 12.4 ? V3(RACK.x, 0.05, RACK.z) : V3(SHEET.x, 0.03, SHEET.z); },
    init(F) {
      F.pivot.position.set(-0.44, 0.014 + F.h / 2, 0.14);
      shaker.position.copy(shRest); sk.position.copy(skRest);
    },
    anim(t, dt, X) {
      const F = X.F, h = F.h;
      const trayP = V3(-0.44, 0.014 + h / 2, 0.14);
      // in the oil the fish lies afloat a centimetre and a half off the iron
      const panP = V3(PAN.x, panFloor + 0.016 + h / 2, PAN.z);
      const rackP = V3(RACK.x, 0.0316 + h / 2, RACK.z);
      const sheetP = V3(SHEET.x, 0.004 + h / 2, SHEET.z);
      const m1 = kf(t, [[0, 0], [3.4, 0], [4.2, 1]]), m2 = kf(t, [[0, 0], [10.2, 0], [11.0, 1]]), m3 = kf(t, [[0, 0], [12.4, 0], [13.0, 1]]);
      /* carried on the spider to just over the rack; the spider is drawn out from under it
         toward the cook (the fish rides up over the trailing rim as it passes) and the fish
         drops the last centimetre onto the bars */
      const slide = smooth(11.05, 11.5, t);
      const drop = smooth(11.42, 11.55, t);
      // after the turn the spider is drawn out from under the floating fish the same way
      const slide2 = smooth(8.0, 8.28, t);
      const overRack = rackP.clone().add(V3(0, 0.014 * (1 - drop), 0));
      const p = V3().lerpVectors(trayP, panP, m1).lerp(overRack, m2).lerp(sheetP, m3);
      p.y += (bump(m1) * 0.12 + bump(m2) * 0.1 + bump(m3) * 0.06) + 0.013 * (bump(slide) + bump(slide2));
      // in the oil it shivers as it fries
      const frying = t > 4.2 && t < 10.3;
      if (frying) { p.y += Math.sin(t * 23) * 0.0008; }
      // turned once, over its long axis
      const flip = kf(t, [[0, 0], [7.3, 0], [8.0, 1]]);
      p.y += bump(flip) * 0.06;
      F.pivot.position.copy(p);
      F.pivot.rotation.set(flip * Math.PI, 0, (bump(m1) - bump(m2)) * 0.12);
      // ---- shaker: up over the fish, shake, back
      const sw = kf(t, [[0, 0], [0.6, 0], [1.1, 1], [2.6, 1], [3.1, 0]]);
      const over = V3(trayP.x + 0.04, trayP.y + h / 2 + 0.15, trayP.z + 0.03);
      shaker.position.lerpVectors(shRest, over, sw);
      shaker.position.y += bump(sw) * 0.05 * (sw < 1 ? 1 : 0);
      const shaking = t > 1.1 && t < 2.6;
      // tipped over the fish, mouth down and away; the shake is a flick of the forearm
      const tip = sw * 2.05;
      const flick = shaking ? Math.sin(t * 24) * 0.16 : 0;
      shaker.rotation.set(flick * 0.5, 0, tip + flick);
      if (shaking) {
        shaker.position.x += Math.sin(t * 24) * 0.008;
        shaker.position.y += Math.max(0, Math.sin(t * 24)) * 0.004;
        const mouth = shaker.position.clone().add(V3(-Math.sin(tip) * 0.1, Math.cos(tip) * 0.1, 0));
        for (let n = 0; n < 4; n++) if (Math.random() < dt * 60) {
          // the fall lands across the flank as the hand travels
          const along = Math.sin(t * 2.1) * 0.35 * L;
          X.extra(0).spawn(mouth.x + along * 0.2, mouth.y, mouth.z, 0.012, { vx: along * 1.4, vz: rand(-0.06, 0.06), floor: trayP.y + h / 2 - 0.004 });
        }
      }
      // ---- the skimmer: under the fish to carry it, in for the turn, out to the rack
      // the fish goes into the oil by hand, by its tail; the spider turns it and lifts it out
      /* in: brought over beside the fish, slid level under it a little deeper than it floats
         (its rim clear of the fish's underside), then raised to just under it */
      const kw = kf(t, [[0, 0], [6.85, 0], [7.15, 1], [8.28, 1], [8.6, 0], [9.65, 0], [9.95, 1], [11.55, 1], [11.9, 0]]);
      const slideUnder = t < 9 ? smooth(7.12, 7.28, t) : smooth(9.92, 10.08, t);
      const rise = t < 9 ? smooth(7.26, 7.38, t) : smooth(10.06, 10.18, t);
      // the basket's floor a millimetre under the fish, never below the pan's floor or the rack
      const under = F.pivot.position.clone(); under.y -= h / 2 - (sk.userData.floor || 0) + 0.001;
      // for the turn the spider stays down in the oil and the fish is flicked up off it and over
      under.y -= bump(flip) * 0.06;
      if (t > 11.0) under.y = Math.max(under.y, 0.0316 + 0.001 - (sk.userData.floor || 0) + 0.002 * drop);
      placeTool(sk, under, -2.3, V3(0, 0, 0));
      const skAt = sk.position.clone();
      // drawn out along its own handle, level, the whole length of its basket and a little more
      const out = t > 10.5 ? slide : (t > 8.0 && t < 8.6 ? slide2 : 1 - slideUnder);
      // far enough that no part of its oval basket is under any part of the fish
      skAt.addScaledVector(V3(Math.sin(2.3), 0, -Math.cos(2.3)), out * (((sk.userData.rx || 0.13) + (sk.userData.rz || 0.08)) * 1.2 + 0.03));
      // while it slides under, it is as deep as its rim, then it rises to the fish
      if ((t > 6.8 && t < 7.4) || (t > 9.6 && t < 10.2)) skAt.y -= 0.0135 * (1 - rise);
      // out of the way when it goes: out from under the fish first, then up and back to its place
      const away = t > 11.5 ? smooth(11.5, 11.7, t) : t > 8.2 && t < 8.6 ? smooth(8.22, 8.4, t) : 0;
      skAt.y += away * 0.05;
      // on the way back it goes up first, so it never sweeps through the fish it has just put down
      const back = (t > 8.28 && t < 8.6) || t > 11.55;
      sk.position.lerpVectors(skRest, skAt, back ? Math.min(1, kw / 0.72) : kw);
      // it comes in over the pan's rim and the ring, not through them
      sk.position.y += (back ? Math.min(1, (1 - kw) * 5) * (kw > 0.3 ? 1 : kw / 0.3) : bump(kw)) * 0.13 * (kw < 1 ? 1 : 0);
      // ---- oil: shimmer always, boil hard when the fish goes in, then a steady fry
      oil.userData.flow(dt, frying ? 3 : 1);
      bubbles.hole = frying ? { x: p.x - PAN.x, z: p.z - PAN.z, rx: L * 0.42, rz: F.w * 0.5 } : null;
      bubbles.active = t < 4.2 ? 0.08 : frying ? (t < 5.6 ? 1 : 0.75) : (t < 10.6 ? 0.4 : 0.1);
      if (t > 4.1 && t < 4.6) for (let n = 0; n < 4; n++) if (Math.random() < dt * 60) X.drips.spawn(p.x + rand(-0.3, 0.3) * L, oilY + 0.005, p.z + rand(-0.06, 0.06), 0.01, { burst: 0.9, floor: 0.0 });
      if (frying && Math.random() < dt * 34) X.steam.emit(PAN.x + rand(-0.75, 0.75) * pr, oilY + 0.02, PAN.z + rand(-0.6, 0.6) * pr, { size: 0.05, life: 2.4, drift: 0.05, alpha: 0.38, rise: 1.2 });
      if (frying && Math.random() < dt * 6) X.drips.spawn(p.x + rand(-0.3, 0.3) * L, oilY + 0.003, p.z + rand(-0.06, 0.06), 0.01, { burst: 0.6, floor: 0.0 });
      flames.userData.tick(t, frying ? 1.0 : 0.7);
      // ---- drains on the rack: oil running off, a little smoke
      if (t > 11.0 && t < 12.6 && Math.random() < dt * 22) X.drips.spawn(p.x + rand(-0.35, 0.35) * L, p.y - h / 2, p.z + rand(-0.05, 0.05), 0.004, { floor: 0.002 });
      if (t > 11.0 && t < 16.4 && Math.random() < dt * 8) X.steam.emit(p.x + rand(-0.3, 0.3) * L, p.y + h / 2, p.z, { size: 0.035, life: 2.2, drift: 0.03, alpha: 0.24 });
      // ---- paper: the sheet goes down, the fish onto it, the paper wraps, the clip goes on
      sleeve.visible = t > 11.6;
      sleeve.material.userData = sleeve.material.userData || {};
      if (sleeve.userData.U) sleeve.userData.U.uGrease.value = smooth(13.4, 16.4, t) * 0.9;
      sleeve.position.set(SHEET.x, 0.003, SHEET.z);
      const wrap = kf(t, [[0, 0], [13.0, 0], [13.9, 1]]);
      const sheetIn = kf(t, [[0, 0], [11.6, 0], [12.2, 1]]);
      sleeve.scale.setScalar(Math.max(0.001, lerp(0.8, 1, sheetIn)));
      sleeve.material.opacity = 1;
      if (Math.abs(wrap - (sleeve.userData.lastWrap ?? -1)) > 1e-4) {
        sleeve.userData.wrapR = h / 2 + 0.006;
        // rebuild for this fish's girth once, then fold
        if (!sleeve.userData.fitted) { let topMax = h / 2;
          if (F.top) for (let ix = -6; ix <= 6; ix++) for (let iz = -6; iz <= 6; iz++) { const y = F.top((ix / 6) * sheetLen * 0.5, (iz / 6) * F.w * 0.5); if (y != null) topMax = Math.max(topMax, y); }
          // the paper's height: from under the fish to just over its highest point, so nothing shows through
          const Hpk = h / 2 + topMax + 0.005;
          const s2 = paperSleeve(sheetLen, [Hpk / 2, F.w * 0.7]); sleeve.geometry.dispose(); sleeve.geometry = s2.geometry; sleeve.userData.wrap = s2.userData.wrap; sleeve.userData.at = s2.userData.at; s2.material.dispose(); sleeve.userData.fitted = true; }
        sleeve.userData.wrap(wrap * 0.9);
        sleeve.userData.lastWrap = wrap;
      }
      const cw = kf(t, [[0, 0], [13.9, 0], [14.5, 1]]);
      clip.visible = t > 13.9;
      // the clip pinches the front rim of the paper near the tail
      const rimL = sleeve.userData.at ? sleeve.userData.at(0.32, 0.5) : V3(0, 0.04, 0.06);
      const rimW = sleeve.localToWorld(rimL.clone());
      clip.position.set(rimW.x, lerp(rimW.y + 0.12, rimW.y - 0.01, cw), rimW.z + 0.002);
      clip.rotation.set(0, 0, -Math.PI / 2 + lerp(0.5, 0, cw));
      /* ---------------- the cook's hands ---------------- */
      // the shaker, tipped and tapped over the fish
      X.hands.tool('R', shaker, sw);
      if (sw > 0.05 && sw < 0.999) X.hands.onFish('L', F, -0.18, 0.1, Math.PI - 0.3, sw * 0.9, 0.014);
      // the skimmer does every move over the oil; the fish goes in by hand, tail first, away
      X.hands.tool('R', sk, kw);
      const lay = kf(t, [[0, 0], [3.1, 0], [3.4, 1], [4.2, 1], [4.5, 0]]);
      if (lay > 0.01) X.hands.pinch('L', F.pivot.localToWorld(V3(0.4 * L, h * 0.25, 0)), Math.PI - 0.3, lay);
      // the paper: one hand folds the near side up, the other holds the far side down
      const fold = kf(t, [[0, 0], [12.8, 0], [13.2, 1], [14.0, 1], [14.4, 0]]);
      if (fold > 0.01) {
        // one hand presses the flap down along its crease, the other holds the far end
        const nearE = sleeve.localToWorld(sleeve.userData.at(0.26, 0.5));
        const farE = sleeve.localToWorld(sleeve.userData.at(-0.42, 0.18));
        void farE;
        X.hands.pinch('R', nearE.add(V3(0, 0.022, 0)), Math.PI - 0.4, fold);
      }
      // the clip is pinched on last
      if (cw > 0.02 && cw < 0.99) X.hands.pinch('R', clip.position.clone().add(V3(0.0, 0.03, 0)), Math.PI - 0.4, 1);
      // ---- spice dusts the flank red, then the hot oil crisps it to appetizing Maillard honey-gold!
      const rub = smooth(1.1, 2.6, t) * 0.22;
      const fry = kf(t, [[0, 0], [4.4, 0], [9.8, 0.92]]);
      const col = new THREE.Color(0xb84a20).lerp(new THREE.Color(0xe29c3c), clamp(fry * 1.35));
      cookFish(F, Math.max(rub, fry), col.getHex(), 0.45 + smooth(4.4, 6, t) * 0.42, clamp(fry * 1.1));
    }
  };
  return st;
}

/* 老兵牛蹄 — a sand pot on a clay stove, an old dark braise with star anise and dried
   chilli. Bring it up, fish in, half a lid, a long low simmer, lift it out dripping. */
function kitchenNiuti(L, FI) {
  const FW = (FI && FI.w) || L * 0.26, FH = (FI && FI.h) || L * 0.16;   // across the board, and thick
  const root = new THREE.Group();
  root.add(buildRoom('niuti').group);

  const board = cuttingBoard(L); board.position.set(-0.44, 0, 0.16); root.add(board);
  const bt = board.userData.top;
  // big enough that the fish lies in it whole: the pot's opening a little over its length
  const ps = Math.max(1, L * 3.8);
  const POT = V3(0.16, 0.246, -0.14);
  const stove = clayStove(0.175 * ps * 0.86); stove.position.set(POT.x, 0, POT.z); root.add(stove);
  const brickM = mat('clay').clone(); brickM.userData.shared = false; brickM.color.setHex(0x7c6456); brickM.roughness = 0.92; brickM.clearcoat = 0.04;
  stove.traverse((o) => { if (o.isMesh && o.material === mat('clay')) o.material = brickM; });
  const pot = sandPot(0.175 * ps, 0.145 * ps); pot.position.copy(POT); root.add(pot);
  // a 砂锅 is rough fired sand outside, black glaze inside
  const sandM = mat('clay').clone(); sandM.userData.shared = false; sandM.color.setHex(0x9a8478); sandM.roughness = 0.9; sandM.clearcoat = 0.05;
  pot.traverse((o) => { if (o.isMesh) o.material = sandM; });
  const pR = 0.175 * ps, pk = ps;
  const glaze = lathe([[pR * 0.38, 0.0075 * pk], [pR * 0.77, 0.021 * pk], [pR * 0.79, 0.09 * pk], [pR * 0.825, 0.146 * pk]].map(([r, y]) => [r * 0.985, y]), 'soy', 48);
  applyCookGlazeFinish(glaze.material, { repeat: [1.7, 1.7], normalScale: 0.18 });
  glaze.position.copy(POT); root.add(glaze);
  const pr = 0.175 * ps * 0.9;
  const braise = liquid(pr, { color: 0x2a0e04, opacity: 1, rough: 0.08, ripple: 0.08, env: 0.18 }); braise.position.set(POT.x, POT.y + 0.1 * ps, POT.z); root.add(braise);
  applyCookGlazeFinish(braise.material, { repeat: [2.4, 2.4], normalScale: 0.20 });
  const floaters = new THREE.Group(); root.add(floaters);
  for (let i = 0; i < 4; i++) { const a = starAnise(); a.userData.o = [rand(-0.7, 0.7) * pr, rand(-0.7, 0.7) * pr, rand(0, 6)]; floaters.add(a); }
  for (let i = 0; i < 4; i++) { const c = chilli(); c.userData.o = [rand(-0.7, 0.7) * pr, rand(-0.7, 0.7) * pr, rand(0, 6)]; c.rotation.y = rand(0, 6.28); floaters.add(c); }
  const bubbles = new Bubbles(root, 70, { r: pr * 0.95, x: POT.x, y: POT.y + 0.1 * ps, z: POT.z, color: 0x3a1a0a, size: 0.006, opacity: 0.9, rough: 0.05 });
  const lid = potLid(0.168 * ps * 1.02); lid.traverse((o) => { if (o.isMesh) o.material = sandM; }); root.add(lid);
  // on the counter clear of the pot and the stove: it comes straight down there
  const lidRest = V3(0.7, 0, -0.34);
  // a flat perforated slice: it has to get under a fish lying on a board and on a pot's floor
  const strainer = flatStrainer(L * 0.56, FW * 0.72, 0.005); root.add(strainer);
  const stRest = V3(-0.1, 0.006, -0.34);
  const BOWL = V3(0.44, 0, 0.3);
  const platRx = L * 0.66, platRz = Math.max(0.115, FW * 1.3);
  const platter = fishPlatter(platRx, platRz); platter.position.copy(BOWL); root.add(platter);
  const bowlR = platRz;
  const plFloor = platter.userData.floor;
  // Rich ruby-mahogany Jiangnan rock-sugar soy reduction pooled round the fish
  const bowlSauce = liquid(platRz * 0.9, { color: 0x6c1d08, opacity: 0.98, rough: 0.022, env: 0.78, depth: 0.004, meniscus: 0.002 });
  bowlSauce.scale.set(platRx / platRz, 1, 1);
  applyCookGlazeFinish(bowlSauce.material, { repeat: [1.6, 1.3], normalScale: 0.24 });
  bowlSauce.position.set(BOWL.x, plFloor + 0.0045, BOWL.z); bowlSauce.visible = false; root.add(bowlSauce);
  // beads of chilli oil on the sauce, and what came out of the pot with the fish
  const oilBeads = new THREE.Group(); oilBeads.visible = false; root.add(oilBeads);
  {
    const om = new THREE.MeshPhysicalMaterial({ color: 0x9a2a08, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.7, alphaMap: softEdgeTex(), depthWrite: false });
    for (let i = 0; i < 90; i++) {
      const a = rand(0, 6.283), r = Math.sqrt(rand(0.25, 1)) * 0.86;
      const b = new THREE.Mesh(new THREE.CircleGeometry(rand(0.0012, 0.0042) * (Math.random() < 0.1 ? 2.2 : 1), 18), om);
      b.rotation.x = -Math.PI / 2; b.scale.y = rand(0.7, 1.3);
      b.position.set(BOWL.x + Math.cos(a) * r * platRx, plFloor + 0.0048, BOWL.z + Math.sin(a) * r * platRz);
      oilBeads.add(b);
    }
    for (let i = 0; i < 3; i++) { const sa = starAnise(); sa.scale.setScalar(0.9); const a = rand(0, 6.28); sa.position.set(BOWL.x + Math.cos(a) * platRx * 0.75, plFloor + 0.005, BOWL.z + Math.sin(a) * platRz * 0.72); oilBeads.add(sa); }
    for (let i = 0; i < 3; i++) { const c = chilli(); c.scale.setScalar(0.75); const a = 2.2 + i * 0.35; c.position.set(BOWL.x + Math.cos(a) * platRx * 0.78, plFloor + 0.006, BOWL.z + Math.sin(a) * platRz * 0.7); c.rotation.set(0, a + 1.3 + i * 0.4, 0); oilBeads.add(c); }
  }
  // the finish on the fish: scallion and red chilli cut fine, a few rings of fresh chilli
  const topping = new THREE.Group(); topping.visible = false;
  const garnishCards = heroGarnishCutouts(Math.max(0.9, L / 0.4)); garnishCards.visible = false; root.add(garnishCards);
  const freshChilli = new THREE.MeshPhysicalMaterial({ color: 0xc8201a, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const sauce = new Drips(root, 220, { color: 0x4a1c08, size: 0.006, opacity: 0.95, grav: 9.8 });

  const st = {
    look: 'niuti', group: root, duration: 19.2, extraFx: [sauce], tickers: [bubbles],
    keys: [
      { t: 0.0, at: [0.0, 0.16, 0.0], az: -20, el: 40, d: 2.0, fov: 40 },
      { t: 1.4, at: [POT.x, POT.y + 0.12 * ps, POT.z], az: 0, el: 50, d: 0.7, fov: 32 },
      { t: 3.0, at: [-0.14, 0.2, 0.0], az: -6, el: 36, d: 0.9, fov: 33 },
      { t: 5.0, at: [POT.x, POT.y + 0.12 * ps, POT.z], az: 12, el: 40, d: 0.7, fov: 32 },
      { t: 7.0, at: [POT.x, POT.y + 0.13 * ps, POT.z], az: 22, el: 26, d: 0.62, fov: 30 },
      { t: 13.0, at: [POT.x, POT.y + 0.12 * ps, POT.z], az: 32, el: 30, d: 0.52, fov: 29 },
      { t: 14.6, at: [POT.x, POT.y + 0.12 * ps, POT.z], az: 14, el: 46, d: 0.62, fov: 31 },
      { t: 16.4, at: [POT.x + 0.1, POT.y + 0.34 * ps, POT.z + 0.08], az: 14, el: 14, d: 0.8, fov: 32 },
      { t: 18.0, at: [BOWL.x, 0.05, BOWL.z], az: 4, el: 42, d: 0.62, fov: 31 },
      { t: 20.4, at: [BOWL.x, 0.035, BOWL.z], az: -10, el: 30, d: 0.48, fov: 30 },
      { t: 28.0, at: [BOWL.x, 0.035, BOWL.z], az: 10, el: 25, d: 0.44, fov: 30 }
    ],
    focus(t) { return t < 3.0 ? V3(-0.44, bt + 0.03, 0.16) : t < 15.8 ? V3(POT.x, POT.y + 0.1 * ps, POT.z) : t < 17.4 ? V3(POT.x + 0.08, POT.y + 0.145 * ps + 0.12, POT.z + 0.06) : V3(BOWL.x, 0.03, BOWL.z); },
    init(F) {
      F.pivot.position.set(-0.44, bt + F.h / 2, 0.16);
      lid.position.copy(lidRest); strainer.position.copy(stRest);
      // how high the fish lies in the pot and on the plate: by their own surfaces
      st.potRest = restHeight(F, pot) + 0.007;
      st.platRest = restHeight(F, platter);
    },
    anim(t, dt, X) {
      const F = X.F, h = F.h;
      // ---- the braise is brought up
      // the braise half-way up the fish once it is in (it rises with the fish in it)
      const lvl = st.potRest + h * kf(t, [[0, -0.45], [1.2, -0.45], [3.0, -0.3], [3.9, -0.3], [4.5, 0.1]]);
      const surf = POT.y + lvl;
      braise.position.y = surf; bubbles.group.position.y = surf;
      // the pot narrows toward its floor: the braise's surface is as wide as the pot is there
      {
        const wall = [[0.4, 0.006], [0.78, 0.02], [0.8, 0.09], [0.84, 0.145]].map(([r, y]) => [r * pR, y * ps]);
        let rr = wall[wall.length - 1][0];
        for (let q = 1; q < wall.length; q++) if (lvl <= wall[q][1]) { const [r0, y0] = wall[q - 1], [r1, y1] = wall[q]; rr = lerp(r0, r1, clamp((lvl - y0) / (y1 - y0))); break; }
        braise.scale.setScalar(Math.max(0.05, rr * 0.985 / pr)); bubbles.r = rr * 0.9;
      }
      braise.userData.flow(dt, t > 1.2 ? 1.4 : 0.6);
      floaters.children.forEach((o) => {
        const [x, z, ph] = o.userData.o;
        const ks = braise.scale.x * 0.85;
        o.position.set(POT.x + x * ks + Math.sin(t * 0.4 + ph) * 0.006, surf + 0.002 + Math.sin(t * 2.1 + ph) * 0.0015, POT.z + z * ks + Math.cos(t * 0.33 + ph) * 0.006);
        o.rotation.y += dt * 0.08;
      });
      const boardP = V3(-0.44, bt + h / 2, 0.16);
      const potP = V3(POT.x, POT.y + st.potRest, POT.z);
      const bowlP = V3(BOWL.x, BOWL.y + st.platRest, BOWL.z);
      const m1 = kf(t, [[0, 0], [3.5, 0], [4.5, 1]]);
      const lift = kf(t, [[0, 0], [15.2, 0], [16.2, 1]]);
      const m2 = kf(t, [[0, 0], [16.6, 0], [17.8, 1]]);
      const high = V3(potP.x + 0.08, POT.y + 0.145 * ps + 0.12, potP.z + 0.06);
      // on the board it rides up onto the slice as the slice goes under it
      const onSlice = smooth(3.15, 3.45, t) * (1 - m1);
      /* never through the pot's wall: in, it goes up off the board and across above the rim,
         then straight down into the pot; out, straight up, across, then down onto the platter.
         Every leg is eased, so nothing jumps where one leg hands over to the next */
      const rimTop = POT.y + 0.145 * ps + 0.008, clearY = rimTop + h / 2 + 0.02;
      const b0 = boardP.clone().add(V3(0, 0.0065 * onSlice, 0));
      const p = V3(lerp(b0.x, potP.x, smooth(0, 0.65, m1)), 0, lerp(b0.z, potP.z, smooth(0, 0.65, m1)));
      p.y = m1 < 0.65 ? lerp(b0.y, clearY, smooth(0, 0.3, m1)) : lerp(clearY, potP.y, smooth(0.65, 1, m1));
      if (lift > 0) { const q = p.clone(); p.set(lerp(q.x, high.x, smooth(0.55, 1, lift)), lerp(q.y, high.y, smooth(0, 0.6, lift)), lerp(q.z, high.z, smooth(0.55, 1, lift))); }
      if (m2 > 0) { const q = p.clone(); p.set(lerp(q.x, bowlP.x, smooth(0, 0.7, m2)), lerp(q.y, bowlP.y, smooth(0.45, 1, m2)), lerp(q.z, bowlP.z, smooth(0, 0.7, m2))); }
      F.pivot.position.copy(p);
      F.pivot.rotation.set(0, 0, 0);
      // ---- the strainer under the fish for every move
      const sw = kf(t, [[0, 0], [3.1, 0], [3.5, 1], [4.5, 1], [4.9, 0], [14.9, 0], [15.2, 1], [17.8, 1], [18.3, 0]]);
      // the slice's floor half a millimetre under the fish's lowest point, level
      const under = p.clone(); under.y -= h / 2 - (strainer.userData.floor || 0) + 0.0005;
      placeTool(strainer, under, -2.4, V3(0, 0, 0), 0, 0);
      const at = strainer.position.clone();
      strainer.position.lerpVectors(stRest, at, sw);
      strainer.position.y += bump(sw) * 0.08 * (sw < 1 ? 1 : 0);
      // ---- half a lid, a long simmer, lid off
      const lw = kf(t, [[0, 0], [5.0, 0], [6.0, 1], [14.0, 1], [14.9, 0]]);
      // half on: pushed back off the axis, it rests flat on the lip (its middle stays inside the
      // lip's arc, so it does not tip in); a crescent of the pot stays open for the steam
      const onP = V3(POT.x - 0.09 * ps, POT.y + 0.145 * ps + 0.0095, POT.z - 0.02);
      /* the pot stands up on the stove, so the lid goes straight up off the lip, across above
         the rim, and only comes down to the counter once it is clear of the pot and the stove */
      {
        const s2 = 1 - lw, clearY = rimTop + 0.03;
        const up = smooth(0, 0.22, s2), across = smooth(0.22, 0.72, s2), down = smooth(0.72, 1, s2);
        lid.position.set(lerp(onP.x, lidRest.x, across), lerp(onP.y, clearY, up) * (1 - down) + lidRest.y * down, lerp(onP.z, lidRest.z, across));
        const tilt = Math.sin(Math.PI * across) * 0.12;
        lid.rotation.set(tilt * 0.4, lw * 0.3, -tilt);
      }
      // ---- bubbles and steam: a lazy blip, then a steady simmer round the fish
      const inPot = m1 > 0.98 && lift < 0.02;
      bubbles.hole = inPot ? { x: 0, z: 0, rx: Math.min(pr * 0.8, L * 0.4), rz: F.w * 0.5 } : null;
      bubbles.active = t < 1.2 ? 0.2 : t < 4.5 ? 0.6 : t < 15 ? 0.85 : 0.35;
      if (Math.random() < dt * (t > 4.5 && t < 15.5 ? 20 : 8)) {
        // with the lid half on, steam leaves through the gap
        const rimY = POT.y + 0.15 * ps;
        const gapX = lw > 0.5 ? POT.x + pr * rand(0.35, 0.8) : POT.x + rand(-0.6, 0.6) * pr;
        X.steam.emit(gapX, rimY + 0.01, POT.z + rand(-0.45, 0.45) * pr, { size: 0.05, life: 3.2, drift: 0.03, alpha: 0.32, rise: 1.2 });
      }
      // ---- the recessed hearth embers breathe
      if (stove.userData.breathe) stove.userData.breathe(t);
      // ---- sauce pours off the lifted fish, thinning as it hangs
      if (t > 15.6 && t < 18.4) {
        const k = 1 - smooth(16.6, 18.4, t);
        for (let n = 0; n < 6; n++) if (Math.random() < dt * 70 * k) {
          const end = Math.random() < 0.5 ? -1 : 1;
          const x = p.x + end * rand(0.25, 0.48) * L, z = p.z + rand(-0.4, 0.4) * F.w;
          X.extra(0).spawn(x, p.y - h * 0.3, z, 0.002, { floor: m2 > 0.6 ? plFloor + 0.004 : surf });
        }
      }
      // the ladle of sauce poured round the fish: it spreads out from under it to the wall
      bowlSauce.visible = t > 17.2;
      { const k = Math.max(0.001, smooth(17.2, 18.6, t)); bowlSauce.scale.set(k * platRx / platRz, 1, k); }
      bowlSauce.userData.flow(dt, 0.35);
      oilBeads.visible = t > 18.3;
      // the topping falls on in a scatter, last of all
      if (!topping.parent) F.pivot.add(topping);
      if (!topping.userData.built && F.top) {
        topping.userData.built = true;
        for (let i = 0; i < 64; i++) {
          const sl = i < 40 ? thread(0.032 * rand(0.7, 1.2), 0.0008, Math.random() < 0.35 ? 'herbPale' : 'herb') : i < 54 ? thread(0.026 * rand(0.8, 1.2), 0.0009, 'chilli') : (() => {
            const r = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0012, 6, 16), freshChilli); const g2 = new THREE.Group(); r.rotation.x = Math.PI / 2 + rand(-0.3, 0.3); g2.add(r); return g2;
          })();
          // heaped along the middle of the fish, thinning out to the sides
          const x = (rand(-0.5, 0.5) + rand(-0.5, 0.5)) * 0.34 * L - 0.04 * L, z = (rand(-0.5, 0.5) + rand(-0.5, 0.5)) * 0.32 * F.w;
          const y = F.top(x, z);
          if (y == null) continue;
          const heap = Math.exp(-Math.pow(x / (0.18 * L), 2) - Math.pow(z / (0.22 * F.w), 2)) * 0.006;
          sl.userData.to = V3(x, y + 0.0012 + heap * Math.random(), z); sl.userData.ry = rand(0, 6.28); sl.userData.t0 = 18.5 + rand(0, 0.5);
          topping.add(sl);
        }
      }
      topping.visible = t > 18.4;
      for (const sl of topping.children) {
        const e = smooth(sl.userData.t0, sl.userData.t0 + 0.35, t);
        sl.position.copy(sl.userData.to); sl.position.y += (1 - e) * 0.08;
        sl.rotation.set(0, sl.userData.ry + (1 - e) * 1.5, 0);
      }
      garnishCards.visible = topping.visible;
      if (garnishCards.visible) {
        placeHeroGarnishCutouts(garnishCards, F, p.x - 0.02 * L, p.z + 0.01 * F.w, 0.42);
      }
      if (t > 18.0 && Math.random() < dt * 7) X.steam.emit(BOWL.x + rand(-0.5, 0.5) * platRx, plFloor + 0.05, BOWL.z + rand(-0.4, 0.4) * platRz, { size: 0.05, life: 3, drift: 0.03, alpha: 0.24 });
      if (t < 3.4 && Math.random() < dt * 6) X.drips.spawn(p.x + rand(-0.3, 0.3) * L, p.y - h * 0.3, p.z + F.w * 0.45, 0.004, { floor: bt });
      /* ---------------- the cook's hands ---------------- */
      X.hands.tool('R', strainer, sw);
      // the lid: half on, half off, by the knob
      const lidMoving = lw > 0.001 && lw < 0.999 ? 1 : 0;
      X.hands.tool('L', lid, lidMoving);
      // the fish is steadied on the board before it goes in
      if (t < 3.6 && sw < 0.4) X.hands.onFish('L', F, -0.1, 0.12, Math.PI - 0.3, smooth(0.6, 1.4, t) * (1 - smooth(3.0, 3.6, t)), bt);
      // ---- luminous Jiangnan caramelized rock-sugar soy glaze (浓油赤酱 · 红亮琥珀挂汁)
      cookFish(F, kf(t, [[0, 0], [5.0, 0], [14.0, 0.95]]), 0x8e2e10, kf(t, [[0, 0], [5, 0], [8, 0.68], [15.4, 0.96]]));
      F.CU.braise.value = kf(t, [[0, 0], [6, 0], [14, 1]]);
    }
  };
  return st;
}

/* 淘米捞 — five stars: a bright open pass, steel wiped to a shine. Fillet along the spine,
   skin down in a hot pan, butter and thyme basted by the spoonful, turned out on slate. */
function kitchenTaomilao(L, FI) {
  const FW = (FI && FI.w) || L * 0.26, FH = (FI && FI.h) || L * 0.16;   // across the board, and thick
  const root = new THREE.Group();
  root.add(buildRoom('taomilao').group);

  const trayM = sizedMat('steel', 4, 3); trayM.normalScale.set(0.12, 0.12);
  const tray = add(root, new RoundedBoxGeometry(Math.max(0.46, L * 1.2), 0.014, 0.28, 2, 0.006), trayM, -0.44, 0.007, 0.12);
  void tray;
  const PAN = V3(0.16, 0.008, -0.1);
  { const hb = hob(0.58); hb.position.set(PAN.x, 0, PAN.z); root.add(hb); }
  const flL = L * 0.62, flW = L * 0.1, flT = L * 0.05;
  const rp = Math.max(0.15, flL * 0.62);
  // the pan's handle points left, so the left hand holds it and the right hand bastes
  const pan = fryingPan(rp); pan.position.copy(PAN); pan.rotation.y = Math.PI; root.add(pan);
  const panOil = liquid(rp * 0.92, { color: 0xa07a2a, opacity: 0.32, rough: 0.02, soft: true, ripple: 0.1, env: 0.6 }); panOil.position.set(PAN.x, PAN.y + 0.0105, PAN.z); root.add(panOil);
  applyCookOilNormal(panOil.material, { repeat: [1.8, 1.8], normalScale: 0.16 });
  const foam = new Bubbles(root, 110, { r: rp * 0.86, x: PAN.x, y: PAN.y + 0.011, z: PAN.z, color: 0xf6dc94, size: 0.0045, opacity: 0.85 });
  const dish = plate(0.06); dish.position.set(0.0, 0, -0.34); root.add(dish);
  const butter = add(root, new RoundedBoxGeometry(0.03, 0.014, 0.022, 2, 0.003), mat('butter'), 0, 0.019, -0.34);
  const butterRest = butter.position.clone();
  const herbs = new THREE.Group(); root.add(herbs);
  for (let i = 0; i < 3; i++) { const s = herbSprig(0.07); s.position.set(0.44 + i * 0.03, 0.004, -0.34 + rand(-0.02, 0.02)); s.rotation.y = rand(-0.3, 0.3); herbs.add(s); }
  for (let i = 0; i < 2; i++) { const gk = garlic(); gk.position.set(0.36 + i * 0.03, 0.0, -0.3); root.add(gk); }
  const SL = V3(0.22, 0, 0.36);
  const sl = slateTile(Math.max(0.36, flL * 1.25), 0.24); sl.position.set(SL.x, 0, SL.z); root.add(sl);
  // the sauce swoosh is drawn on, left to right, by a brush you never see
  const sw = (() => {
    const [c, g] = makeCanvas(512, 256);
    g.clearRect(0, 0, 512, 256);
    /* a brush stroke, not a ribbon: many bristle tracks along one curve, the stroke loaded
       and wide where the brush lands, thinning and breaking up into dry streaks as it runs
       out, with a pool at the start and a few beads of herb oil set beside it */
    const P = (u) => {
      const x0 = 40, y0 = 196, x1 = 160, y1 = 236, x2 = 310, y2 = 120, x3 = 480, y3 = 70;
      const v = 1 - u;
      return [v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3];
    };
    const N = 46;
    for (let k = 0; k < N; k++) {
      const off = (k / (N - 1) - 0.5);
      const dry = Math.random();
      const shade = 0.75 + Math.random() * 0.35;
      g.strokeStyle = `rgba(${(64 * shade) | 0},${(18 * shade) | 0},${(8 * shade) | 0},${0.35 + Math.random() * 0.55})`;
      g.lineWidth = 1.2 + Math.random() * 2.4;
      g.lineCap = 'round';
      g.beginPath();
      let started = false;
      const end = 1 - Math.abs(off) * (0.6 + dry * 0.5);     // outer bristles run out first
      for (let i = 0; i <= 80; i++) {
        const u = (i / 80) * end;
        const [x, y] = P(u);
        const width = 44 * (1 - u * 0.75);
        // tangent normal for the bristle offset
        const [xa, ya] = P(Math.min(1, u + 0.01)), [xb, yb] = P(Math.max(0, u - 0.01));
        const tx = xa - xb, ty = ya - yb, tl = Math.hypot(tx, ty) || 1;
        const px = x - (ty / tl) * off * width, py = y + (tx / tl) * off * width;
        const gap = u > 0.55 && Math.sin(u * 60 + k * 3.1) > 0.75 - dry * 0.6;
        if (gap) { started = false; continue; }
        if (!started) { g.moveTo(px, py); started = true; } else g.lineTo(px, py);
      }
      g.stroke();
    }
    // the pool where the spoon landed
    const gd = g.createRadialGradient(46, 196, 2, 46, 196, 30);
    gd.addColorStop(0, 'rgba(58,16,7,0.95)'); gd.addColorStop(0.7, 'rgba(58,16,7,0.9)'); gd.addColorStop(1, 'rgba(58,16,7,0)');
    g.fillStyle = gd; g.beginPath(); g.ellipse(46, 196, 30, 24, 0.2, 0, 6.284); g.fill();
    // herb oil beads, set apart from the sauce
    for (let i = 0; i < 7; i++) {
      const [x, y] = P(0.12 + i * 0.1);
      const r = 2.4 + Math.random() * 2.6;
      g.fillStyle = 'rgba(60,110,30,0.92)'; g.beginPath(); g.arc(x + 10, y + 34, r, 0, 6.284); g.fill();
      g.fillStyle = 'rgba(220,255,180,0.7)'; g.beginPath(); g.arc(x + 10 - r * 0.3, y + 34 - r * 0.3, r * 0.3, 0, 6.284); g.fill();
    }
    const tx = texFrom(c);
    const m = new THREE.MeshPhysicalMaterial({ map: tx, color: 0xb04a2a, transparent: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.4, sheenColor: new THREE.Color(0xff9a60), sheenRoughness: 0.3, specularIntensity: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const U = { uReveal: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uReveal = U.uReveal;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uReveal;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= smoothstep(uReveal, uReveal - 0.06, vMapUv.x);');
    };
    m.customProgramCacheKey = () => 'cook-swoosh';
    /* the stroke has a body: thick where the spoon landed, thinning as it ran out, with a
       rounded section that catches the lamp along its crest */
    const LEN = Math.max(0.3, flL * 1.05), WID = 0.16;
    const NU = 72, NV = 14, pos = [], uv = [], idx = [];
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      // the canvas stroke runs from x≈40 to x≈480 and sags; follow the same shape
      const [cx, cy] = P(u);
      for (let j = 0; j <= NV; j++) {
        const v = j / NV * 2 - 1;
        // a brush stroke's pressure: it lands fat, eases, swells once more, and flicks off fine
        const press = Math.pow(1 - u, 0.9) * (0.72 + 0.28 * Math.sin(u * Math.PI * 1.6 + 0.4)) + 0.015;
        const halfW = (17 * press) / 512 * LEN * 1.1;
        const th = lerp(0.0016, 0.00025, Math.pow(u, 0.6)) * Math.pow(Math.max(0, 1 - v * v), 0.6);
        const px = (cx / 512 - 0.5) * LEN;
        const pz = (cy / 256 - 0.5) * WID * 1.6 + v * halfW;
        pos.push(px, th, pz);
        // across the ribbon, map the whole painted stroke (its own half-width in canvas pixels)
        const paintedHalf = (44 * (1 - u * 0.75)) / 256;
        uv.push(cx / 512, 1 - (cy / 256 + v * paintedHalf));
      }
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b = a + NV + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sg.setIndex(idx); sg.computeVertexNormals();
    m.polygonOffset = false; m.depthWrite = true; m.side = THREE.DoubleSide;
    const p = new THREE.Mesh(sg, m);
    p.position.set(SL.x, 0.0125, SL.z + 0.01);
    p.castShadow = true; p.receiveShadow = true;
    p.userData.U = U;
    // beads of herb oil set beside the stroke: small glossy domes, each with its own highlight
    const beadM = new THREE.MeshPhysicalMaterial({ color: 0x3e7a1c, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transmission: 0.25, thickness: 0.002, ior: 1.47 });
    const beads = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const u = 0.14 + i * 0.095;
      const [cx, cy] = P(u);
      const r = (2.6 - i * 0.22) / 1000 * (0.85 + Math.random() * 0.3);
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), beadM);
      b.scale.set(r, r * 0.55, r);
      b.position.set((cx / 512 - 0.5) * LEN, 0, (cy / 256 - 0.5) * WID * 1.6 + 0.018 + i * 0.0006);
      b.userData.u = u;
      beads.add(b);
    }
    p.add(beads);
    p.userData.beads = beads;
    return p;
  })();
  root.add(sw);
  const knife = chefKnife(); knife.scale.setScalar(1.15); root.add(knife);
  const knRest = V3(-0.74, 0.0102, 0.3);
  const sp = spatula(); sp.scale.setScalar(clamp(flL / 0.24, 0.85, 1.5)); root.add(sp);
  const spRest = V3(0.66, 0.012, 0.2);
  const baster = spoon(0.2); root.add(baster);
  const bsRest = V3(0.5, 0.012, 0.06);
  const garnish = microGreens(7); garnish.visible = false; root.add(garnish);
  const garnishCards = heroGarnishCutouts(Math.max(0.82, flL / 0.26)); garnishCards.visible = false; root.add(garnishCards);
  // flakes of sea salt on the skin, last
  const salt = new THREE.Group(); salt.visible = false; root.add(salt);
  {
    const sm = new THREE.MeshPhysicalMaterial({ color: 0xf4f2ee, roughness: 0.25, transmission: 0.4, thickness: 0.001, ior: 1.54, clearcoat: 0.6 });
    for (let i = 0; i < 26; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(rand(0.0012, 0.0026), rand(0.0004, 0.0008), rand(0.001, 0.0022)), sm);
      f.rotation.set(rand(-0.4, 0.4), rand(0, 6.28), rand(-0.4, 0.4));
      f.userData.o = [rand(-0.32, 0.3), rand(-0.35, 0.35)];
      salt.add(f);
    }
  }
  const twz = tweezers(0.18); root.add(twz);
  const twRest = V3(0.52, 0.004, 0.3);
  const fil = makeFillet(flL, flW, flT);
  const filG = new THREE.Group(); fil.mesh.rotation.y = -Math.PI / 2; filG.add(fil.mesh); filG.visible = false; root.add(filG);
  const baste = new Drips(root, 140, { color: 0xe8b040, size: 0.0045, opacity: 0.95 });

  const st = {
    look: 'taomilao', group: root, duration: 16.6, extraFx: [baste], tickers: [foam],
    keys: [
      { t: 0.0, at: [0.0, 0.12, 0.0], az: -18, el: 42, d: 1.9, fov: 40 },
      { t: 1.6, at: [-0.44, 0.05, 0.12], az: -8, el: 44, d: 0.56, fov: 32 },
      { t: 3.6, at: [-0.44, 0.05, 0.12], az: 6, el: 36, d: 0.52, fov: 31 },
      { t: 4.8, at: [-0.12, 0.08, 0.02], az: 8, el: 38, d: 0.8, fov: 33 },
      { t: 6.2, at: [PAN.x, 0.04, PAN.z], az: 12, el: 34, d: 0.56, fov: 31 },
      { t: 9.2, at: [PAN.x, 0.05, PAN.z], az: 22, el: 22, d: 0.48, fov: 30 },
      { t: 11.6, at: [PAN.x, 0.05, PAN.z], az: 8, el: 38, d: 0.54, fov: 31 },
      { t: 13.2, at: [SL.x, 0.03, SL.z], az: 2, el: 44, d: 0.62, fov: 31 },
      { t: 15.2, at: [SL.x, 0.03, SL.z], az: -14, el: 30, d: 0.52, fov: 30 },
      { t: 17.2, at: [SL.x, 0.028, SL.z], az: -6, el: 26, d: 0.36, fov: 29 },
      { t: 26.0, at: [SL.x, 0.028, SL.z], az: 12, el: 20, d: 0.33, fov: 29 }
    ],
    focus(t) { return t < 3.9 ? V3(-0.44, 0.04, 0.12) : t < 5.6 ? V3(-0.1, 0.08, 0.02) : t < 12.2 ? V3(PAN.x, 0.03, PAN.z) : V3(SL.x, 0.02, SL.z); },
    init(F) {
      F.pivot.position.set(-0.44, 0.014 + F.h / 2, 0.12);
      knife.position.copy(knRest); knife.quaternion.copy(qOf(-Math.PI / 2, -0.25, 0));
      knife.userData.cut = 0.06;
      sp.position.copy(spRest); baster.position.copy(bsRest);
      twz.position.copy(twRest); twz.rotation.set(0, 0.6, 0);
      F.CU.carve.value = 0;
    },
    anim(t, dt, X) {
      const F = X.F, h = F.h;
      const fishP = V3(-0.44, 0.014 + h / 2, 0.12);
      F.pivot.position.copy(fishP);
      // ---- the knife runs along the spine, head to tail, blade near flat
      const kw = kf(t, [[0, 0], [1.4, 0], [1.9, 1], [3.6, 1], [4.1, 0]]);
      const run = smooth(1.9, 3.6, t);
      const run2 = run * run * (3 - 2 * run);
      // the blade flat on the backbone, across the fish, its edge toward the head and the
      // handle out past the belly toward the cook; drawn from the tail up to behind the head
      const spineY = fishP.y + h * 0.1;
      const along = lerp(0.32, -0.22, run2) * L;
      _q2.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(0, 0, -1), V3(1, 0, 0), V3(0, -1, 0)));
      const kRun = V3(fishP.x + along, spineY, fishP.z + F.w * 0.5 + 0.012);
      knife.position.lerpVectors(knRest, kRun, kw);
      knife.position.y += bump(kw) * 0.06 * (kw < 1 ? 1 : 0);
      qOf(-Math.PI / 2, -0.25, 0, _q1);
      knife.quaternion.copy(_q1).slerp(_q2, kw);
      // ---- the fillet comes away, then to the pan skin down, then turned out on slate
      filG.visible = t > 3.7;
      const fTop = V3(fishP.x, fishP.y + h * 0.18, fishP.z);
      const panP = V3(PAN.x, PAN.y + 0.011, PAN.z);
      // Seat thick flaky fillet steak proudly on top of the slate (flipped Math.PI puts +0.76*flT below origin!)
      const slP = V3(SL.x - 0.01, 0.0125 + flT * 0.78, SL.z - 0.02);
      const peel = kf(t, [[0, 0], [3.7, 0], [4.3, 1]]);
      const toPan = kf(t, [[0, 0], [4.6, 0], [5.6, 1]]);
      const toSlate = kf(t, [[0, 0], [12.0, 0], [13.2, 1]]);
      const fp = V3().lerpVectors(fTop, panP, toPan).lerp(slP, toSlate);
      fp.y += peel * 0.02 * (1 - toPan) + bump(toPan) * 0.1 + bump(toSlate) * 0.12;
      filG.position.copy(fp);
      // turned over in the air on the way to the slate: skin side up
      const flip = toSlate;
      filG.rotation.set(flip * Math.PI + bump(peel) * 0.12, 0, bump(toPan) * 0.06);
      // pressed flat as it hits the pan, then it relaxes
      filG.scale.y = 1 - 0.18 * bump(smooth(5.5, 6.3, t));
      fil.U.uFlesh.value = kf(t, [[0, 0], [5.6, 0], [11.4, 0.8]]);
      fil.U.uSkin.value = kf(t, [[0, 0], [5.6, 0], [11.8, 1]]);
      // ---- the spatula: carries the fillet to the pan, presses it, turns it out
      // it comes over at a hand's pace, not a flick: half a second from the rest to under the fillet
      const spw = kf(t, [[0, 0], [4.1, 0], [4.6, 1], [5.6, 1], [6.3, 1], [6.6, 0], [11.7, 0], [12.0, 1], [13.2, 1], [13.6, 0]]);
      const under = filG.position.clone(); under.y -= flip > 0.5 ? -0.002 : 0.004;
      const press = t > 5.5 && t < 6.4;
      if (press) under.y = panP.y + flT * 1.3;
      placeTool(sp, under, -Math.PI / 2 - 0.15, V3(0, 0, 0.055 * sp.scale.x), press ? 0 : 0);
      const spAt = sp.position.clone();
      sp.position.lerpVectors(spRest, spAt, spw);
      sp.position.y += bump(spw) * 0.05 * (spw < 1 ? 1 : 0);
      sp.rotation.z = flip > 0 && flip < 1 ? -bump(flip) * 0.6 : 0;
      // ---- butter in, melting to foam; thyme in
      const bIn = kf(t, [[0, 0], [7.0, 0], [7.7, 1]]);
      const bAt = V3(PAN.x + rp * 0.55, PAN.y + 0.016, PAN.z + rp * 0.2);
      butter.position.lerpVectors(butterRest, bAt, bIn); butter.position.y += bump(bIn) * 0.08;
      const melt = 1 - smooth(7.7, 9.2, t);
      butter.scale.set(Math.max(0.001, 0.6 + 0.4 * melt), Math.max(0.001, melt), Math.max(0.001, 0.6 + 0.4 * melt));
      butter.visible = melt > 0.02;
      herbs.children.forEach((hb, k) => {
        const e = kf(t, [[0, 0], [7.6 + k * 0.12, 0], [8.2 + k * 0.12, 1]]);
        const from = V3(0.44 + k * 0.03, 0.004, -0.34), to = V3(PAN.x + rp * (0.5 - k * 0.12), PAN.y + 0.012, PAN.z - rp * 0.45 + k * 0.03);
        hb.position.lerpVectors(from, to, e); hb.position.y += bump(e) * 0.07;
      });
      foam.hole = toPan > 0.98 && toSlate < 0.02 ? { x: 0, z: 0, rx: flL * 0.5, rz: flW * 1.0 } : null;
      foam.active = t < 5.6 ? 0.05 : t < 7.7 ? 0.45 : t < 12 ? 1 : 0.1;
      foam.mat.color.set(t < 7.7 ? 0xf4e8c0 : 0xf0cf7a);
      panOil.userData.flow(dt, t > 5.6 && t < 12 ? 2.2 : 0.6);
      // ---- baste: three spoonfuls, tipped over the fillet
      const bw = kf(t, [[0, 0], [8.4, 0], [8.8, 1], [11.6, 1], [12.0, 0]]);
      const cyc = clamp((t - 8.8) / 0.92, 0, 2.999);
      const cu = cyc - Math.floor(cyc);
      // the pan is tipped toward the cook; the butter gathers at the near right and is spooned from there
      const scoop = V3(PAN.x + rp * 0.55, PAN.y + 0.016, PAN.z + rp * 0.45);
      const pour = V3(PAN.x + rand(-0.002, 0.002), PAN.y + 0.09, PAN.z);
      const bp = V3().lerpVectors(scoop, pour, smooth(0.15, 0.45, cu) * (1 - smooth(0.82, 1.0, cu)));
      const tilt = smooth(0.45, 0.62, cu) * (1 - smooth(0.78, 0.92, cu));
      baster.position.lerpVectors(bsRest, bp, bw);
      baster.position.y += bump(bw) * 0.05 * (bw < 1 ? 1 : 0);
      baster.rotation.set(-0.35 * bw, 0.75 + 0.4 * (1 - bw), -1.3 * tilt * bw);
      baster.visible = bw > 0.01 || (t > 13.2 && t < 14.9);
      baster.userData.fill.visible = bw > 0.99 && cu > 0.12 && cu < 0.62 && t < 11.6;
      if (t > 13.2 && t < 14.9) {
        // the spoon's back drags the sauce across the slate, left to right, lifting at the end
        const d2 = clamp((t - 13.3) / 1.2);
        const sx = lerp(-0.46, 0.46, d2) * Math.max(0.3, flL * 1.05);
        const sz = lerp(0.03, -0.012, d2 * d2);
        // the back of the bowl drawn across the slate: bowl down, its lowest point on the stone,
        // the handle rising toward the cook
        baster.rotation.set(-0.25, -1.35, 0);
        baster.position.set(SL.x + sx, 0.0125 + 0.0162 + smooth(0.86, 1.0, d2) * 0.07, SL.z + 0.01 + sz);
      }
      if (bw > 0.99 && tilt > 0.3) for (let n = 0; n < 3; n++) if (Math.random() < dt * 60) X.extra(0).spawn(bp.x + rand(-0.01, 0.01), bp.y - 0.006, bp.z + rand(-0.02, 0.0), 0.004, { vz: 0.05, floor: panP.y + flT * 0.9 });
      // ---- sizzle
      if (t > 5.6 && t < 12.2 && Math.random() < dt * 22) X.steam.emit(PAN.x + rand(-0.7, 0.7) * rp, PAN.y + 0.03, PAN.z + rand(-0.6, 0.6) * rp, { size: 0.045, life: 2.2, drift: 0.04, alpha: 0.3, rise: 1 });
      if (t > 13.0 && Math.random() < dt * 5) X.steam.emit(slP.x + rand(-0.3, 0.3) * flL, slP.y + 0.03, slP.z, { size: 0.03, life: 2.4, drift: 0.02, alpha: 0.18 });
      // ---- the plate: the sauce drawn on, a sprig on top
      const rev = kf(t, [[0, -0.05], [13.3, -0.05], [14.5, 1.1]]);
      sw.userData.U.uReveal.value = rev;
      for (const b of sw.userData.beads.children) b.visible = t > 14.6 + b.userData.u * 0.5;
      // the swoosh is drawn by the spoon: it runs the stroke, bowl down, as the sauce appears
      const drawing = t > 13.2 && t < 14.8;
      garnish.visible = t > 14.4;
      const gw = kf(t, [[0, 0], [14.4, 0], [15.1, 1]]);
      // where the fillet's skin actually is, once it lies on the slate
      const topAt = (x, z) => {
        if (!st.topCache) st.topCache = new Map();
        const key = `${x.toFixed(4)},${z.toFixed(4)}`;
        if (st.topCache.has(key)) return st.topCache.get(key);
        const y = fil.topWorld(x, z) ?? slP.y + flT * 0.5;
        if (t > 13.4) st.topCache.set(key, y);
        return y;
      };
      const gx = slP.x - flL * 0.1, gz = slP.z - 0.004;
      const gTo = V3(gx, t > 13.3 ? topAt(gx, gz) - 0.0008 : slP.y + flT * 0.5, gz);
      garnish.position.set(gTo.x, lerp(gTo.y + 0.16, gTo.y, gw), gTo.z);
      garnish.rotation.set(0, 0.4, 0);
      garnishCards.visible = garnish.visible;
      if (garnishCards.visible) {
        placeHeroGarnishCutouts(garnishCards, fil, gTo.x - flL * 0.01, gTo.z, 0.38);
      }
      // the salt falls from the fingers in a short shower, onto the skin
      salt.visible = t > 15.3;
      salt.children.forEach((f, k) => {
        const e = smooth(15.3 + k * 0.012, 15.6 + k * 0.012, t);
        const [ox, oz] = f.userData.o;
        const fx = slP.x + ox * flL, fz = slP.z + oz * flW;
        f.position.set(fx, topAt(fx, fz) + 0.0003 + (1 - e) * 0.12, fz);
      });
      F.pivot.visible = true;
      // the frame left behind on the tray once the fillet is off
      F.CU.carve.value = kf(t, [[0, 0], [1.9, 0], [3.7, 1]]);
      cookFish(F, kf(t, [[0, 0], [2.4, 0], [4.0, 0.12]]), 0xd8c8bc, 0);

      /* ---------------- the cook's hands ---------------- */
      const boardY = 0.014;
      // the knife hand, and the off hand flat on the fish, moving ahead of the blade
      // filleting along the back: the hand over the handle, palm down, index along the spine
      X.hands.tool('R', knife, kw);
      if (kw > 0.05 && toPan < 0.2) X.hands.onFish('L', F, -0.3, 0.06, Math.PI - 0.15, kw, boardY);
      // the spatula lifts the fillet; the butter and the thyme go in by hand
      X.hands.tool('R', sp, Math.max(spw, 0));
      const bPinch = kf(t, [[0, 0], [6.9, 0], [7.2, 1], [7.75, 1], [8.0, 0]]);
      if (bPinch > 0.01) X.hands.pinch('L', butter.position.clone().add(V3(0, 0.012, 0)), Math.PI - 0.3, bPinch);
      const hPinch = kf(t, [[0, 0], [7.5, 0], [7.8, 1], [8.5, 1], [8.8, 0]]);
      if (hPinch > 0.01 && bPinch < 0.05) {
        const hb = herbs.children[Math.min(2, Math.max(0, Math.floor((t - 7.6) / 0.14)))];
        if (hb) X.hands.pinch('L', hb.position.clone().add(V3(0.02, 0.012, 0)), Math.PI - 0.4, hPinch);
      }
      // basting: the spoon in the right hand, the pan's handle in the left
      X.hands.tool('R', baster, Math.max(bw, drawing ? 1 : 0));
      const panHold = kf(t, [[0, 0], [8.5, 0], [8.9, 1], [11.9, 1], [12.3, 0]]);
      if (panHold > 0.01 && hPinch < 0.05) X.hands.tool('L', pan, panHold);
      // the sprig is set with tweezers
      const twW = kf(t, [[0, 0], [14.3, 0], [14.7, 1], [15.0, 1], [15.3, 0]]);
      twz.visible = twW > 0.01;
      if (twW > 0.01) {
        // the tweezers' tips hold the sprig: the tool is placed so its tip sits on it
        const gp = garnish.position.clone();
        // the tips on the sprig, the tweezers rising from it up and back toward the cook
        twz.quaternion.setFromUnitVectors(V3(1, 0, 0), V3(0.35, 0.62, 0.7).normalize());
        twz.position.copy(gp).add(V3(0, 0.004, 0));
        X.hands.tool('L', twz, twW);
      }
    }
  };
  return st;
}

/* the neutral station while the player picks a kitchen: the catch on a wet board */
function kitchenPrep(L, FI) {
  const FW = (FI && FI.w) || L * 0.26, FH = (FI && FI.h) || L * 0.16;   // across the board, and thick
  const root = new THREE.Group();
  root.add(buildRoom('prep').group);
  const board = cuttingBoard(L); root.add(board);
  const bt = board.userData.top;
  const knife = chefKnife(); knife.position.set(-0.08, bt + 0.0088, Math.min(0.2, board.userData.d * 0.5 - 0.03)); knife.quaternion.copy(qOf(-Math.PI / 2, 0.2, 0)); root.add(knife);
  const steel = honingSteel(); steel.position.set(-0.52, 0.012, 0.18); steel.rotation.set(0, 0.4, Math.PI / 2 - 0.02); root.add(steel);
  const tw = towel(0.2, 0.26); tw.position.set(0.5, 0, -0.18); tw.rotation.y = -0.25; root.add(tw);
  for (let i = 0; i < 6; i++) { const s = i < 4 ? scallionSliver(0.05) : gingerSliver(0.04); s.position.set(0.48 + rand(-0.04, 0.04), 0.004, 0.22 + rand(-0.04, 0.04)); s.rotation.y = rand(0, 6.28); root.add(s); }
  for (let i = 0; i < 2; i++) { const hb = herbSprig(0.07); hb.position.set(0.42 + rand(-0.03, 0.03), 0.004, 0.08 + rand(-0.03, 0.03)); hb.rotation.y = rand(0, 6.28); root.add(hb); }
  const st = {
    look: 'prep', group: root, duration: 1e9,
    keys: [
      { t: 0.0, at: [0.0, -0.06, 0.10], az: 0, el: 40, d: 0.96, fov: 34 },
      { t: 5.0, at: [0.0, -0.06, 0.10], az: 6, el: 35, d: 0.82, fov: 33 },
      { t: 30.0, at: [0.0, -0.06, 0.10], az: 12, el: 33, d: 0.76, fov: 33 }
    ],
    focus() { return V3(0, bt + 0.03, 0); },
    init(F) { F.pivot.position.set(0, bt + F.h / 2, -0.02); F.pivot.rotation.set(0, 0.06, 0); },
    anim(t, dt, X) {
      const F = X.F;
      if (Math.random() < dt * 7) X.drips.spawn(F.pivot.position.x + rand(-0.35, 0.35) * L, F.pivot.position.y - F.h * 0.25, F.pivot.position.z + F.w * 0.47, 0.004, { floor: bt });
    }
  };
  return st;
}

const RIG = { siji: kitchenSiji, jiahua: kitchenJiahua, niuti: kitchenNiuti, taomilao: kitchenTaomilao, prep: kitchenPrep };

/* one lighting look per kitchen lives with the rooms (ROOM_LOOK in cookset_slimshi.js) */
const LOOK = ROOM_LOOK;

/* drop a built tree's GPU memory; shared geometries, materials and painted maps stay cached */
function disposeStation(root) {
  if (!root) return;
  const mats = new Set(), texs = new Set();
  const takeTex = (v) => {
    if (v && v.isTexture && !v.isRenderTargetTexture && !(v.userData && v.userData.shared)) texs.add(v);
  };
  root.traverse((o) => {
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    if (o.isInstancedMesh && o.dispose) o.dispose();
    for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) {
      if (m && !(m.userData && m.userData.shared)) mats.add(m);
    }
  });
  for (const m of mats) {
    for (const k in m) takeTex(m[k]);
    if (m.dispose) m.dispose();
  }
  for (const t of texs) t.dispose();
}

/* ------------------------------------------------------------------ the module */

/* what a recipe (recipes_slimshi.js) may build with */
const KIT = {
  THREE, V3, G, add, tube, lathe, mat, sizedMat, seg, kf, bump, smooth, qOf, placeTool, flankY, cookFish, makeFillet,
  cuttingBoard, chefKnife, towel, thread, scallionSliver, gingerSliver, herbSprig, microGreens, chilli, starAnise, garlic,
  plate, deepBowl, fishPlatter, steamer, steamerLid, wok, fryingPan, oilPan, gasRing, wireRack, spider, sandPot, potLid,
  clayStove, spoon, tweezers, slateTile, spatula, flatStrainer, hob, paperPacket, liquid, softEdgeTex, Drips, Bubbles,
  buildRoom, rand, clamp, lerp, makeCanvas, texFrom, normalsFrom, RoundedBoxGeometry, smoothstep01, makeFish,
  layFinsOnDish, restHeight, shredBand, threadOnFish, placeToolOver, toolDepth, rebuildTop: buildTopGrid, poseCookFish,
  garlicScoreCut, gasFlame: laminarGasFlame
};

/* the kitchen's builders, for the developer pages (cookhandlab) that grip the real tools */
export const COOK_KIT = KIT;

/* Warm Kaiseki / Private-Kitchen 3-Point Culinary Lighting presets (3800K-4400K overhead softbox +
   warm linen bounce fill + crisp specular rim kicker so porcelain, wok oil & fish glazes gleam cleanly) */
const CULINARY_LOOK = {
  prep:     { keyAngle: 0.54, key: [0xfff0da, 3.35, [-0.42, 1.56, 0.82]], fill: [0xffebd2, 0.48], rim: [0xfff4e2, 1.15], hemi: [0xffebd0, 0x30241a, 0.20], env: 0.44, exposure: 0.94, steam: 0xf2ece2, warm: 0.055 },
  siji:     { keyAngle: 0.54, key: [0xffecd2, 3.40, [-0.38, 1.56, 0.78]], fill: [0xffe4c4, 0.46], rim: [0xfff2de, 1.25], hemi: [0xffe6c6, 0x261a12, 0.18], env: 0.46, exposure: 0.94, steam: 0xf4eee4, warm: 0.065 },
  jiahua:   { keyAngle: 0.54, key: [0xffe2ba, 3.55, [0.04, 1.54, 0.66]],  fill: [0xffdeb8, 0.44], rim: [0xffeed8, 1.28], hemi: [0xffdca8, 0x1e1814, 0.18], env: 0.48, exposure: 0.95, steam: 0xece6dc, warm: 0.06 },
  niuti:    { keyAngle: 0.54, key: [0xffe0b4, 3.65, [-0.36, 1.52, 0.82]], fill: [0xffdcb4, 0.46], rim: [0xffd8a4, 1.32], hemi: [0xffdbb2, 0x22160e, 0.20], env: 0.52, exposure: 0.98, steam: 0xf0e6d8, warm: 0.07 },
  taomilao: { keyAngle: 0.54, key: [0xfff3e2, 3.45, [-0.35, 1.58, 0.74]], fill: [0xfff0dc, 0.52], rim: [0xfff8ee, 1.26], hemi: [0xfff2e0, 0x423a32, 0.22], env: 0.46, exposure: 0.93, steam: 0xf8f4ec, warm: 0.045 }
};

export function createCook(engine) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(33, 16 / 9, 0.02, 12);

  /* Kaiseki / Private-Kitchen 3-Point Culinary Lighting:
     1) Overhead warm softbox key (3800K-4400K) with wide soft penumbra
     2) Warm linen bounce fill from the lens side lifting dark crevices
     3) Crisp grazing specular rim + subtle cross-kicker making porcelain, oil & glazes gleam */
  const hemi = new THREE.HemisphereLight(0xffebd0, 0x2a1e15, 0.22);
  scene.add(hemi);
  const key = new THREE.SpotLight(0xfff0da, 10, 0, 0.56, 1.0, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.002;
  key.shadow.radius = 4;
  key.shadow.camera.near = 0.2; key.shadow.camera.far = 4.0;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xffead0, 0.48); fill.position.set(0.92, 1.08, 1.55); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xfff4e2, 1.22); rim.position.set(0.58, 1.34, -1.52); scene.add(rim);
  const kicker = new THREE.DirectionalLight(0xffe6c4, 0.42); kicker.position.set(-0.95, 0.92, -1.15); scene.add(kicker);

  // Warm studio culinary softbox probe fallback
  let env = null;
  {
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(6, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 p;
        void main(){
          vec3 d = normalize(p);
          vec3 c = mix(vec3(0.11, 0.075, 0.05), vec3(1.02, 0.84, 0.64), smoothstep(-0.3, 0.7, d.y));
          c += vec3(4.2, 3.5, 2.6) * smoothstep(0.92, 0.992, dot(d, normalize(vec3(-0.28, 0.9, 0.32))));
          c += vec3(1.8, 1.5, 1.15) * smoothstep(0.86, 0.98, dot(d, normalize(vec3(0.55, 0.55, -0.62))));
          c += vec3(2.4, 2.1, 1.7) * smoothstep(0.038, 0.0, abs(d.y - 0.54)) * smoothstep(0.22, -0.32, d.z);
          gl_FragColor = vec4(c, 1.0);
        }`
    })));
    const pm = new THREE.PMREMGenerator(engine.renderer);
    env = pm.fromScene(es, 0.02).texture;
    pm.dispose();
    es.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  scene.environment = env;
  scene.environmentIntensity = 0.46;
  /* Chef hands are hidden by default (`profile.settings.showCookHands === true` or `?cookhands=1` opt-in)
     so knives, ladles, spiders and chopsticks frame the food cleanly like a culinary documentary without
     plastic forearms blocking the dish. When opted in, lazy GLBs load on demand with wide lens fade. */
  const urlCookHands = (() => {
    try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('cookhands') === '1'; } catch (_) { return false; }
  })();
  const cookHandsEnabled = () => urlCookHands || !!(profile && profile.settings && profile.settings.showCookHands === true);
  const arms = createChefArms(scene, { lazy: !cookHandsEnabled() });
  // the counter top: hands come in over it, not up through it
  arms.setFloor(0);
  // dissolve forearms & sleeves well before they can ever intrude near the close-up macro lens
  arms.fade(0.11, 0.19, 0.16, 0.28);

  /* What the choreography says about the cook's hands this frame. Every call takes an
     engagement w (0 = out of the picture, 1 = on the work); the hand leads the tool, so it is
     on the handle before the tool travels. Anything not asked for this frame goes back down. */
  const _hm = new THREE.Matrix4(), _hp = V3(), _hf = V3();
  const HANDS = {
    arms,
    begin() {
      arms.idle('R'); arms.idle('L');
      if (!cookHandsEnabled()) arms.show(false);
      HANDS.held.R = null; HANDS.held.L = null; HANDS.heldW.R = 0; HANDS.heldW.L = 0;
    },
    held: { R: null, L: null }, heldW: { R: 0, L: 0 },
    loaded() { return cookHandsEnabled() && arms.loaded; },
    /* hold a tool by the handle spec it carries (tool.userData.handle) */
    tool(side, tool, w, { fingers = null, handle = tool.userData.handle, lead = 0.3 } = {}) {
      if (!handle || w <= 0.001) return;
      HANDS.held[side] = tool; HANDS.heldW[side] = w;
      if (!cookHandsEnabled()) return;
      if (!arms.loaded) { arms.ensureLoaded(); return; }
      const H = arms.hand(side);
      const g = gripPose(H, handle.kind || 'grip', handle.r);
      handOnHandle(H, tool, g, { c: handle.c, axis: handle.axis, up: handle.up, fingers }, _hm);
      /* the knuckles of a hand on a handle hang below it: where they would go into the board
         or the counter, tool and hand are raised together, so the grip stays exact */
      if (R.station) {
        // and never into the food: a cook's knuckles ride over the fish, they do not sink in it
        const ss = stationSurf(R.station), F = R.item;
        // (a knuckle well under a fish that is up in the air is under it, not in it)
        const surf = F && F.topWorld ? (x, z, yq) => { const y = ss(x, z), f = F.topWorld(x, z); return f == null || (yq != null && yq < f - F.h * 1.3) ? y : Math.max(y, f + 0.001); } : ss;
        const lift = knuckleLift(H, g, handle, _hm, surf);
        if (lift > 0) { tool.position.y += lift; tool.updateMatrixWorld(true); _hm.elements[13] += lift; }
      }
      arms.set(side, _hm, g.pose, clamp(w / lead));
    },
    /* lay a hand flat on a height field: surf(x, z) → world y (or null off it) */
    flat(side, surf, x, z, yawFwd, w, pose = HP.flat) {
      if (!cookHandsEnabled() || w <= 0.001) return;
      if (!arms.loaded) { arms.ensureLoaded(); return; }
      const H = arms.hand(side);
      const y = surf(x, z);
      if (y == null) return;
      _hf.set(Math.sin(yawFwd), 0, Math.cos(yawFwd));
      handFlatOn(H, (a, b) => surf(a, b), _hp.set(x, y, z), _hf, _hm);
      arms.set(side, _hm, pose, clamp(w / 0.3), surf);
    },
    /* steady the fish: the palm on its flank, the fingers draping over it onto the board */
    onFish(side, F, u, v, yawFwd, w, floorY) {
      if (!cookHandsEnabled() || !arms.loaded || w <= 0.001 || !F.topWorld) return;
      const surf = (x, z) => { const y = F.topWorld(x, z); return y == null ? floorY : y; };
      const p = F.pivot.localToWorld(V3(u * F.len, 0, v * F.w));
      HANDS.flat(side, surf, p.x, p.z, yawFwd, w);
    },
    /* pads of thumb and index at a point; the hand comes from `fromYaw` */
    pinch(side, p, yawFwd, w, up = null) {
      if (!cookHandsEnabled() || w <= 0.001) return;
      if (!arms.loaded) { arms.ensureLoaded(); return; }
      const H = arms.hand(side);
      _hf.set(Math.sin(yawFwd), -0.5, Math.cos(yawFwd)).normalize();
      handPinchAt(H, p, _hf, up || V3(0.2 * -Math.cos(yawFwd), 1, 0.2 * Math.sin(yawFwd)).normalize(), _hm);
      arms.set(side, _hm, HP.pinch, clamp(w / 0.3));
    }
  };

  const pass = new CookPass(scene, camera);
  pass.configure(cookQuality(engine.quality, cookFastPath(engine)));
  // the engine rebuilds its composer on a quality change; follow its msaa and AO
  const offQuality = bus.on('quality', (q) => { try { pass.configure(cookQuality(q, cookFastPath(engine, q))); } catch (_) { /* keep the last setting */ } });
  const drips = new Drips(scene, 160, { color: 0xdcecff, size: 0.0045, opacity: 0.9 });
  const finishSpark = new Drips(scene, 108, { color: 0xffdf98, size: 0.0055, opacity: 0.95, grav: 11.6 });
  const steam = new Steam(scene, 320);
  // Transient effects are hidden during the depth prepass read by the steam.
  const sharedSoftObjects = [steam.mesh, drips.points, finishSpark.points];
  pass.softObjects = sharedSoftObjects;
  {
    const su = steam.material.uniforms;
    su.uDepth.value = pass.rtDepth.depthTexture;
    su.uRes.value = pass.depthResolution;
    su.uSoft.value = 1;
    su.uCam.value.set(camera.near, camera.far);
  }

  const uiMount = (typeof document !== 'undefined' && document.getElementById('ui')) || document.body;

  const cookStyle = document.createElement('style');
  cookStyle.id = 'cook-ui-style-slimshi';
  cookStyle.textContent = `
    #cookui.hidden { display: none !important; }
    #cookui:not(.hidden) { z-index: 42 !important; }

    /* Stage 2 (choose): light Xuan-paper × pastel picker anchored in bottom ~48-50dvh */
    #cookui.pick {
      inset: auto 0 0 0 !important;
      z-index: 42 !important;
      max-height: min(50dvh, 464px) !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      gap: 8px !important;
      padding: 10px 20px calc(16px + env(safe-area-inset-bottom, 0px)) !important;
      justify-content: flex-end;
    }
    #cookui.pick .ttl {
      flex: 0 0 auto;
      font-family: var(--serif) !important;
      font-size: clamp(13.5px, 1.5vw, 17.5px) !important;
      font-weight: 600 !important;
      line-height: 1.35 !important;
      color: #182838 !important;
      text-shadow: none !important;
      background: rgba(252, 250, 245, 0.94) !important;
      border: 1px solid rgba(24, 40, 56, 0.13) !important;
      box-shadow: 0 8px 24px rgba(16, 32, 48, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.92) !important;
      backdrop-filter: blur(14px) saturate(1.15);
      -webkit-backdrop-filter: blur(14px) saturate(1.15);
      border-radius: 999px;
      padding: 6px 18px;
      max-width: min(920px, 95vw);
      text-align: center;
    }
    #cookui.pick .cards {
      flex: 1 1 auto;
      min-height: 0;
      width: min(1100px, 100%) !important;
      max-height: calc(min(50dvh, 464px) - 104px) !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      overscroll-behavior: contain;
      padding: 4px 6px 8px !important;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 12px !important;
    }
    #cookui.pick .ck {
      min-height: auto !important;
      border-radius: 18px !important;
      padding: 12px 14px 12px !important;
      background: rgba(252, 250, 245, 0.94) !important;
      border: 1px solid rgba(24, 40, 56, 0.12) !important;
      box-shadow: 0 12px 30px rgba(16, 32, 48, 0.13), inset 0 1px 0 rgba(255, 255, 255, 0.92) !important;
      color: #182838 !important;
      backdrop-filter: blur(14px) saturate(1.12);
      -webkit-backdrop-filter: blur(14px) saturate(1.12);
      overflow: visible;
    }
    #cookui.pick .ck:hover {
      background: rgba(254, 252, 248, 0.97) !important;
      border-color: rgba(181, 131, 46, 0.36) !important;
      transform: none !important;
      box-shadow: 0 14px 32px rgba(16, 32, 48, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.94) !important;
    }
    #cookui.pick .ck.five {
      border-color: rgba(189, 138, 48, 0.48) !important;
      box-shadow: 0 0 0 1px rgba(189, 138, 48, 0.18), 0 14px 32px rgba(16, 32, 48, 0.15) !important;
    }
    #cookui.pick .ck .ck-room-banner {
      margin: -2px -2px 8px !important;
      height: 52px !important;
      border-radius: 12px !important;
      border: 1px solid rgba(24, 40, 56, 0.08) !important;
    }
    #cookui.pick .ck b {
      color: #182838 !important;
      font-size: 20px !important;
      font-weight: 600 !important;
      line-height: 1.25;
    }
    #cookui.pick .ck .st {
      color: #87560d !important;
      font-size: 12.5px !important;
      font-weight: 600;
    }
    #cookui.pick .ck p {
      color: #33485c !important;
      font-size: 12.5px !important;
      line-height: 1.46 !important;
      margin: 6px 0 0 !important;
    }
    #cookui.pick .ck .nodish {
      color: #495d70 !important;
      font-size: 12px !important;
    }
    #cookui.pick .dishes {
      gap: 6px !important;
      margin-top: 8px !important;
    }
    #cookui.pick .dish {
      min-height: 44px !important;
      width: 100%;
      padding: 8px 11px !important;
      border-radius: 13px !important;
      background: linear-gradient(180deg, rgba(255, 253, 249, 0.95), rgba(243, 249, 246, 0.90)) !important;
      border: 1px solid rgba(34, 98, 81, 0.20) !important;
      color: #182838 !important;
      box-shadow: 0 2px 8px rgba(16, 32, 48, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.9) !important;
    }
    #cookui.pick .dish:hover {
      background: linear-gradient(180deg, #effaf4, #ddf2e7) !important;
      border-color: rgba(25, 108, 86, 0.45) !important;
      transform: translateY(-1px) !important;
      box-shadow: 0 6px 16px rgba(20, 82, 65, 0.12) !important;
    }
    #cookui.pick .dish .dn {
      color: #182838 !important;
      font-size: 16px !important;
      font-weight: 600;
      line-height: 1.25;
    }
    #cookui.pick .dish .dish-buff {
      color: #155845 !important;
      font-size: 11.5px !important;
      font-weight: 600;
      line-height: 1.32;
    }
    #cookui.pick .dish small {
      color: #364b5f !important;
      font-size: 11px !important;
      line-height: 1.35 !important;
    }
    #cookui.pick .dish-pic {
      width: 54px !important;
      height: 38px !important;
      border-radius: 8px !important;
      border: 1px solid rgba(24, 40, 56, 0.12) !important;
    }
    #cookui.pick .back {
      flex: 0 0 auto;
      min-height: 40px !important;
      min-width: 148px;
      margin-top: 0 !important;
      padding: 8px 22px !important;
      border-radius: 999px !important;
      background: rgba(252, 250, 245, 0.95) !important;
      color: #182838 !important;
      border: 1px solid rgba(24, 40, 56, 0.16) !important;
      box-shadow: 0 8px 22px rgba(16, 32, 48, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.92) !important;
      font-size: 14.5px !important;
      font-weight: 600 !important;
    }
    #cookui.pick .back:hover {
      background: #eef6fc !important;
      color: #144878 !important;
      border-color: rgba(22, 77, 130, 0.28) !important;
    }

    /* Stage 3 (cook): compact non-blocking TOP step pill */
    #cookui.cooking {
      inset: calc(14px + env(safe-area-inset-top, 0px)) 16px auto 16px !important;
      padding: 0 !important;
      max-height: none !important;
      overflow: visible !important;
      gap: 5px !important;
      z-index: 42 !important;
      pointer-events: none !important;
    }
    #cookui.cooking > * { pointer-events: none !important; }
    #cookui.cooking .now {
      background: rgba(252, 250, 245, 0.92) !important;
      color: #182838 !important;
      text-shadow: none !important;
      border: 1px solid rgba(24, 40, 56, 0.12);
      box-shadow: 0 8px 24px rgba(16, 32, 48, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(14px) saturate(1.15);
      -webkit-backdrop-filter: blur(14px) saturate(1.15);
      border-radius: 999px;
      padding: 6px 18px;
      font-size: clamp(16px, 2vw, 21px) !important;
      line-height: 1.25;
      align-items: center !important;
      justify-content: center;
      flex-wrap: wrap;
      gap: 8px !important;
      max-width: min(740px, 94vw);
      text-align: center;
    }
    #cookui.cooking .now .by { color: #33485c !important; font-size: 13px !important; }
    #cookui.cooking .now .st { color: #87560d !important; font-size: 13px !important; }
    #cookui.cooking .step {
      background: rgba(252, 250, 245, 0.88);
      color: #24384c !important;
      text-shadow: none !important;
      border: 1px solid rgba(24, 40, 56, 0.10);
      box-shadow: 0 4px 14px rgba(16, 32, 48, 0.10);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-radius: 999px;
      padding: 3px 14px;
      min-height: 24px !important;
      font-size: 13px !important;
      line-height: 1.4;
      max-width: min(680px, 92vw);
      text-align: center;
    }
    #cookui.cooking .step:empty { display: none !important; }

    /* Stage 4 (done): unobstructed Xuan-paper reward & exit card */
    #cookui.done,
    #cookui.cook-done-panel {
      inset: auto 0 0 0 !important;
      z-index: 43 !important;
      padding: 12px 16px calc(20px + env(safe-area-inset-bottom, 0px)) !important;
      max-height: min(72dvh, 480px) !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      justify-content: flex-end !important;
    }
    #cookui.done .cook-reward-card,
    #cookui.cook-done-panel .cook-reward-card {
      width: min(640px, 94vw) !important;
      max-width: min(640px, 94vw) !important;
      padding: 18px 20px 16px !important;
      border-radius: 22px !important;
      background: linear-gradient(180deg, rgba(254, 252, 248, 0.97), rgba(247, 243, 235, 0.95)) !important;
      border: 1px solid rgba(24, 40, 56, 0.13) !important;
      box-shadow: 0 22px 54px rgba(14, 28, 42, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.94) !important;
      backdrop-filter: blur(16px) saturate(1.15);
      -webkit-backdrop-filter: blur(16px) saturate(1.15);
      color: #182838 !important;
      pointer-events: auto !important;
    }
    #cookui.done .cr-head b { color: #182838 !important; font-size: 18.5px !important; }
    #cookui.done .cr-desc { color: #155845 !important; font-size: 13px !important; font-weight: 600; }
    #cookui.done .cook-tasting-badge {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      margin: 0 0 13px;
      padding: 8px 13px;
      border-radius: 13px;
      background: linear-gradient(90deg, rgba(251, 243, 224, 0.92), rgba(238, 248, 243, 0.92));
      border: 1px solid rgba(181, 131, 46, 0.25);
      font-family: var(--serif);
      line-height: 1.35;
    }
    #cookui.done .cook-tasting-lead {
      font-size: 13.5px;
      font-weight: 700;
      color: #784b08;
    }
    #cookui.done .cook-tasting-sub {
      font-size: 12px;
      font-weight: 600;
      color: #2c4356;
    }
    #cookui.done .cr-acts {
      display: grid !important;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)) !important;
      gap: 10px !important;
    }
    #cookui.done .cr-acts .btn {
      min-height: 44px !important;
      width: 100%;
      padding: 10px 14px !important;
      font-size: 14.5px !important;
      line-height: 1.3 !important;
      border-radius: 14px !important;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    /* Compact low-profile bottom bar for Stage 3 (cook) ONLY */
    #cook-craft-hud {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: calc(14px + env(safe-area-inset-bottom, 0px));
      z-index: 41;
      display: none;
      pointer-events: none;
      color: #182838;
      font: 500 13.5px/1.35 var(--serif);
    }
    #cook-craft-hud .cook-craft-bar {
      pointer-events: auto;
      max-width: min(860px, 96vw);
      margin: 0 auto;
      background: linear-gradient(180deg, rgba(253, 251, 246, 0.94), rgba(245, 240, 231, 0.91));
      border: 1px solid rgba(24, 40, 56, 0.13);
      box-shadow: 0 16px 42px rgba(16, 32, 48, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(16px) saturate(1.15);
      -webkit-backdrop-filter: blur(16px) saturate(1.15);
      border-radius: 20px;
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    #cook-craft-hud .cook-craft-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-height: 40px;
    }
    #cook-craft-hud .cook-craft-head {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1 1 auto;
    }
    #cook-craft-hud .cook-craft-chip {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(23, 104, 83, 0.10);
      border: 1px solid rgba(23, 104, 83, 0.20);
      font-size: 11.5px;
      font-weight: 600;
      color: #155845;
      white-space: nowrap;
    }
    #cook-craft-hud .cook-craft-stage-title {
      flex: 0 0 auto;
      font-size: 15.5px;
      font-weight: 700;
      color: #182838;
      white-space: nowrap;
    }
    #cook-craft-hud .cook-craft-stage-prompt {
      min-width: 0;
      flex: 1 1 auto;
      font-size: 12.5px;
      color: #364b5f;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #cook-craft-hud .cook-craft-modes {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    #cook-craft-hud .cook-craft-pill-btn {
      appearance: none;
      min-height: 40px;
      min-width: 68px;
      padding: 0 11px;
      border-radius: 12px;
      border: 1px solid rgba(24, 40, 56, 0.14);
      background: rgba(255, 255, 255, 0.84);
      color: #2b4054;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background .15s ease, color .15s ease, border-color .15s ease, transform .12s ease;
    }
    #cook-craft-hud .cook-craft-pill-btn:hover {
      background: #f0f7fc;
      color: #154572;
    }
    #cook-craft-hud .cook-craft-pill-btn[data-active="1"] {
      background: linear-gradient(180deg, #e2f5ec, #cdebe0);
      border-color: rgba(23, 104, 83, 0.38);
      color: #114f3e;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75);
    }
    #cook-craft-hud .cook-craft-pill-btn.skip {
      background: linear-gradient(180deg, #fbf3e2, #f4e4c3);
      border-color: rgba(181, 131, 46, 0.34);
      color: #6d4306;
    }
    #cook-craft-hud .cook-craft-pill-btn.skip:hover {
      background: linear-gradient(180deg, #fdf6e8, #f7e9cb);
      color: #563302;
    }
    #cook-craft-hud .cook-craft-main {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
    }
    #cook-craft-hud .cook-craft-meter-col {
      flex: 1 1 200px;
      min-width: 150px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    #cook-craft-hud .cook-craft-meters { display: block; }
    #cook-craft-hud .cook-craft-meter {
      position: relative;
      height: 15px;
      border-radius: 999px;
      background: rgba(24, 40, 56, 0.10);
      overflow: hidden;
      border: 1px solid rgba(24, 40, 56, 0.09);
    }
    #cook-craft-hud .cook-craft-zone {
      position: absolute;
      top: 1px;
      bottom: 1px;
      border-radius: 999px;
      background: linear-gradient(90deg, rgba(64, 178, 138, 0.38), rgba(36, 156, 118, 0.62));
      box-shadow: 0 0 10px rgba(36, 156, 118, 0.22);
    }
    #cook-craft-hud .cook-craft-fill {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      border-radius: 999px;
      background: linear-gradient(90deg, rgba(242, 184, 64, 0.62), rgba(217, 96, 44, 0.74));
    }
    #cook-craft-hud .cook-craft-cursor {
      position: absolute;
      top: -1px;
      bottom: -1px;
      width: 9px;
      border-radius: 999px;
      background: linear-gradient(180deg, #ffffff, #f0c265);
      box-shadow: 0 0 0 1.5px rgba(24, 40, 56, 0.32), 0 0 12px rgba(235, 165, 52, 0.45);
    }
    #cook-craft-hud .cook-craft-subline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      line-height: 1.2;
      min-width: 0;
    }
    #cook-craft-hud .cook-craft-feedback {
      font-weight: 600;
      color: #5b4628;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      flex: 1 1 auto;
    }
    #cook-craft-hud .cook-craft-tip {
      flex: 0 0 auto;
      color: #495d70;
      white-space: nowrap;
    }
    #cook-craft-hud .cook-craft-scores {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    #cook-craft-hud .cook-craft-score-pill {
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      gap: 4px;
      padding: 5px 8px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.76);
      border: 1px solid rgba(24, 40, 56, 0.10);
      font-size: 11.5px;
      white-space: nowrap;
    }
    #cook-craft-hud .cook-craft-score-pill i {
      font-style: normal;
      color: #495d70;
    }
    #cook-craft-hud .cook-craft-score-pill b {
      font-size: 13px;
      font-weight: 700;
      color: #182838;
    }
    #cook-craft-hud .cook-craft-cta {
      flex: 0 0 auto;
      appearance: none;
      min-height: 42px;
      min-width: 146px;
      padding: 0 15px;
      border-radius: 13px;
      border: 0;
      background: linear-gradient(180deg, #1f6c57, #165242);
      color: #f7fffb;
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: .02em;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 8px 20px rgba(22, 82, 66, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.24);
      transition: transform .12s ease, filter .15s ease;
    }
    #cook-craft-hud .cook-craft-cta:hover { filter: brightness(1.06); }
    #cook-craft-hud .cook-craft-cta:active { transform: scale(0.97); }

    @media (max-width: 960px) {
      #cookui.pick .cards { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px !important; }
    }
    @media (max-height: 640px) {
      #cookui.pick { padding: 8px 16px calc(12px + env(safe-area-inset-bottom, 0px)) !important; gap: 6px !important; }
      #cookui.pick .cards { max-height: calc(min(50dvh, 464px) - 92px) !important; }
      #cookui.pick .ck p { display: none !important; }
      #cookui.pick .ck .ck-room-banner { height: 42px !important; margin-bottom: 6px !important; }
    }
    @media (max-width: 720px) {
      #cookui.pick { padding: 10px 12px calc(14px + env(safe-area-inset-bottom, 0px)) !important; }
      #cookui.pick .cards { grid-template-columns: minmax(0, 1fr) !important; }
      #cookui.pick .ck p { display: none !important; }
      #cook-craft-hud {
        left: 8px;
        right: 8px;
        bottom: calc(10px + env(safe-area-inset-bottom, 0px));
      }
      #cook-craft-hud .cook-craft-bar {
        padding: 9px 11px;
        gap: 6px;
        border-radius: 18px;
      }
      #cook-craft-hud .cook-craft-top {
        flex-wrap: wrap;
        min-height: 0;
        gap: 6px;
      }
      #cook-craft-hud .cook-craft-chip { display: none; }
      #cook-craft-hud .cook-craft-stage-prompt { display: none; }
      #cook-craft-hud .cook-craft-head { flex: 1 1 100%; justify-content: space-between; }
      #cook-craft-hud .cook-craft-modes {
        order: 3;
        width: 100%;
        display: grid;
        grid-template-columns: 1fr 1fr 1.15fr;
        gap: 6px;
      }
      #cook-craft-hud .cook-craft-pill-btn {
        width: 100%;
        min-width: 0;
        padding: 0 8px;
        font-size: 12px;
      }
      #cook-craft-hud .cook-craft-main {
        flex-wrap: wrap;
        gap: 7px;
        min-height: 0;
      }
      #cook-craft-hud .cook-craft-scores {
        order: -1;
        width: 100%;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 5px;
      }
      #cook-craft-hud .cook-craft-score-pill { padding: 3px 4px; font-size: 11px; }
      #cook-craft-hud .cook-craft-score-pill b { font-size: 12px; }
      #cook-craft-hud .cook-craft-meter-col { min-width: 120px; flex: 1 1 140px; }
      #cook-craft-hud .cook-craft-tip { display: none; }
      #cook-craft-hud .cook-craft-cta {
        min-width: 126px;
        padding: 0 12px;
        font-size: 12.5px;
      }
    }
  `;
  (document.head || document.documentElement).appendChild(cookStyle);

  /* The preparation card: the cook module owns it, so a first load shows what it is doing
     without the UI having to know about the kitchen's own files. It lives over the pass. */
  const prepping = document.createElement('div');
  prepping.id = 'cook-prep';
  prepping.className = 'fishloader-cook-host';
  prepping.setAttribute('aria-live', 'polite');
  prepping.style.cssText = 'position:fixed;inset:0;display:none;place-items:center;z-index:40;pointer-events:none;';
  const prepShell = document.createElement('div');
  prepShell.className = 'fishloader-cook-shell';
  const prepFishBar = createCuteFishBar(prepShell, {
    compact: false,
    variant: 'cook',
    progress: 0.16,
    creepCap: 0.94,
    creepRate: 1.5,
    title: '正在升起灶火 · 备齐刀俎鲜材…',
    subtitle: 'Lighting Kitchen Hearth · Prepping Fresh Catch…',
    kicker: 'RIVER KITCHEN'
  });
  prepping.appendChild(prepShell);
  prepping.__fishloaderController = prepFishBar;
  uiMount.appendChild(prepping);

  const R = {
    pass, scene, camera, state: 'idle', t: 0, active: false, fading: false,
    station: null, rigKey: null, c: null, item: null, dish: null, onReady: null, onDone: null,
    readyFired: false, doneFired: false, orbit: 0, orbitV: 0, COOKS, THREE,
    doneHero: { active: false, t: 0, glaze: 0, rim: 0, orbitDeg: 0, steamBursts: 0, dolly: 0, quality: 0, focus: null },
    lights: { key, fill, rim, hemi }, arms
  };

  const craftHud = document.createElement('div');
  craftHud.id = 'cook-craft-hud';
  craftHud.innerHTML = `
    <div class="cook-craft-bar">
      <div class="cook-craft-top">
        <div class="cook-craft-head">
          <span class="cook-craft-chip" data-role="chef-badge">名厨掌勺</span>
          <strong class="cook-craft-stage-title" data-role="stage-title">第一式 · 运刀改花</strong>
          <span class="cook-craft-stage-prompt" data-role="stage-prompt"></span>
        </div>
        <div class="cook-craft-modes">
          <button type="button" class="cook-craft-pill-btn" data-cook-action="assist">顺手提鲜</button>
          <button type="button" class="cook-craft-pill-btn" data-cook-action="auto">主厨代劳</button>
          <button type="button" class="cook-craft-pill-btn skip" data-cook-action="skip-to-done">直接出锅 ›</button>
        </div>
      </div>
      <div class="cook-craft-main">
        <div class="cook-craft-meter-col">
          <div class="cook-craft-meters">
            <div class="cook-craft-meter" data-role="timing-meter"><span class="cook-craft-zone" data-role="timing-zone"></span><span class="cook-craft-cursor" data-role="timing-cursor"></span></div>
            <div class="cook-craft-meter" data-role="heat-meter" style="display:none"><span class="cook-craft-zone" data-role="heat-zone"></span><span class="cook-craft-fill" data-role="heat-fill"></span><span class="cook-craft-cursor" data-role="heat-cursor"></span></div>
          </div>
          <div class="cook-craft-subline">
            <span class="cook-craft-feedback" data-role="feedback"></span>
            <span class="cook-craft-tip" data-role="stage-tip-right"></span>
          </div>
        </div>
        <div class="cook-craft-scores">
          <span class="cook-craft-score-pill" data-metric="knife"><i data-role="m-label">刀工</i><b>82</b></span>
          <span class="cook-craft-score-pill" data-metric="fire"><i data-role="m-label">火候</i><b>80</b></span>
          <span class="cook-craft-score-pill" data-metric="freshness"><i data-role="m-label">鲜度</i><b>88</b></span>
          <span class="cook-craft-score-pill" data-metric="aroma"><i data-role="m-label">色香</i><b>80</b></span>
        </div>
        <button type="button" class="cook-craft-cta" data-cook-action="stage-press">轻点落刀 (空格)</button>
      </div>
    </div>`;
  uiMount.appendChild(craftHud);
  const HUD = {
    root: craftHud,
    chefBadge: craftHud.querySelector('[data-role="chef-badge"]'),
    stageTitle: craftHud.querySelector('[data-role="stage-title"]'),
    stagePrompt: craftHud.querySelector('[data-role="stage-prompt"]'),
    timingMeter: craftHud.querySelector('[data-role="timing-meter"]'),
    timingZone: craftHud.querySelector('[data-role="timing-zone"]'),
    timingCursor: craftHud.querySelector('[data-role="timing-cursor"]'),
    heatMeter: craftHud.querySelector('[data-role="heat-meter"]'),
    heatZone: craftHud.querySelector('[data-role="heat-zone"]'),
    heatFill: craftHud.querySelector('[data-role="heat-fill"]'),
    heatCursor: craftHud.querySelector('[data-role="heat-cursor"]'),
    cta: craftHud.querySelector('[data-cook-action="stage-press"]'),
    assistBtn: craftHud.querySelector('[data-cook-action="assist"]'),
    autoBtn: craftHud.querySelector('[data-cook-action="auto"]'),
    skipBtn: craftHud.querySelector('[data-cook-action="skip-to-done"]'),
    tipRight: craftHud.querySelector('[data-role="stage-tip-right"]'),
    feedback: craftHud.querySelector('[data-role="feedback"]'),
    metricCards: [...craftHud.querySelectorAll('[data-metric]')]
  };
  function setCraftPulse(text, color = '#6e4b1f') {
    if (!R.craft) return;
    R.craft.feedback = text;
    R.craft.feedbackColor = color;
    R.craft.feedbackT = 1.65;
  }
  function consumeCraftTap() {
    if (!R.craft || !R.craft.input) return false;
    const tap = !!R.craft.input.tap;
    R.craft.input.tap = false;
    return tap;
  }
  function craftScoreOf(C) {
    if (!C) return 80;
    return Math.round(C.metrics.knife * 0.29 + C.metrics.fire * 0.31 + C.metrics.freshness * 0.22 + C.metrics.aroma * 0.18 + (C.guide && C.guide.perfectMatch ? 4 : 0));
  }
  function craftFocus() {
    if (R.station && R.station.focus) {
      try {
        const f = R.station.focus(Math.min(R.t, (R.station.duration || R.t) + 0.01));
        if (f && typeof f.x === 'number') return f.clone();
        if (Array.isArray(f)) return V3(f[0], f[1], f[2]);
      } catch (_) { /* keep fallback */ }
    }
    return R.item && R.item.pivot ? R.item.pivot.position.clone() : V3();
  }
  function emitCraftAroma(strength = 1, tint = 0xffe6bc) {
    const p = craftFocus();
    const L = (R.item && R.item.len) || 0.32;
    for (let i = 0; i < Math.max(1, Math.round(2 * strength)); i++) {
      steam.emit(p.x + rand(-0.15, 0.15) * L, p.y + 0.02 + rand(0, 0.03), p.z + rand(-0.08, 0.08), { size: 0.04 + 0.02 * strength, life: 1.8 + 0.8 * strength, drift: 0.035, alpha: 0.24 + 0.08 * strength, rise: 0.9 + 0.4 * strength, tint });
    }
  }
  function emitOilBurst(strength = 1) {
    const p = craftFocus();
    for (let i = 0; i < Math.max(2, Math.round(5 * strength)); i++) {
      finishSpark.spawn(p.x + rand(-0.06, 0.06), p.y + 0.03 + rand(0, 0.03), p.z + rand(-0.04, 0.04), 0.003, { burst: 0.16 + 0.12 * strength, vy: 0.1, floor: p.y + 0.01 });
    }
    emitCraftAroma(0.9 + 0.5 * strength, 0xffefcf);
  }
  function resetDoneHero() {
    R.doneHero = { active: false, t: 0, glaze: 0, rim: 0, orbitDeg: 0, steamBursts: 0, dolly: 0, quality: 0, focus: null };
    if (R.item && R.item.CU) {
      R.item.CU.heroOil.value = 0;
      R.item.CU.heroSweep.value = 0.1;
    }
  }
  function beginDoneHero() {
    const result = buildCraftResult();
    const quality = clamp((((result && result.overall) || craftScoreOf(R.craft || null)) - 84) / 16, 0, 1);
    R.doneHero = {
      active: true, t: 0, glaze: 0, rim: 0, orbitDeg: 0, steamBursts: 0, dolly: 0,
      quality, focus: craftFocus()
    };
  }
  function updateDoneHero(dt) {
    const H = R.doneHero;
    if (!H || !H.active || !R.item || !R.item.CU) return;
    H.t += dt;
    H.glaze = smooth(0, 0.7, H.t);
    H.rim = smooth(0, 0.85, H.t);
    H.dolly = smooth(0, 1.15, H.t);
    H.orbitDeg = 4.5 * smooth(0.25, 1.2, H.t);
    H.focus = craftFocus();
    R.item.CU.heroOil.value = H.glaze * (0.74 + H.quality * 0.26);
    R.item.CU.heroSweep.value = lerp(0.12, 0.90, H.glaze);
    R.item.CU.wet.value = Math.max(R.item.CU.wet.value, 0.18 + H.glaze * 0.32);
    const p = H.focus || craftFocus();
    const L = (R.item && R.item.len) || 0.32;
    const strength = 0.72 + H.quality * 0.58;
    if (H.t < 0.72) {
      if (Math.random() < dt * (18 + strength * 22)) {
        finishSpark.spawn(p.x + rand(-0.10, 0.10) * L, p.y + 0.026 + rand(0, 0.024), p.z + rand(-0.06, 0.06), 0.0025, { burst: 0.12 + 0.15 * strength, vy: 0.11, floor: p.y + 0.012 });
      }
      if (Math.random() < dt * (16 + strength * 16)) {
        steam.emit(p.x + rand(-0.18, 0.18) * L, p.y + 0.025 + rand(0, 0.03), p.z + rand(-0.08, 0.08), { size: 0.045 + 0.018 * strength, life: 2.4 + 0.9 * strength, drift: 0.04, alpha: 0.22 + 0.10 * strength, rise: 1.15 + 0.45 * strength, tint: 0xfff4e3 });
        H.steamBursts++;
      }
    } else if (Math.random() < dt * 5) {
      steam.emit(p.x + rand(-0.16, 0.16) * L, p.y + 0.03, p.z + rand(-0.07, 0.07), { size: 0.05, life: 3.2, drift: 0.028, alpha: 0.18, rise: 1.0, tint: 0xf8efe4 });
      H.steamBursts++;
    }
  }
  function buildCraftResult() {
    const C = R.craft;
    if (!C || C.result || !R.dish) return C ? C.result : null;
    const overall = craftScoreOf(C);
    const stars = overall >= 95 ? 5 : 4;
    const potency = +(stars >= 5 ? 1.18 + Math.max(0, overall - 95) * 0.008 : 1.0 + Math.max(0, overall - 84) * 0.0035).toFixed(3);
    const premiumMul = +(((C.guide && C.guide.flavorPremiumMul) || 1.08) * (stars >= 5 ? 1.08 : 1.0)).toFixed(3);
    const coinBonus = +((((C.guide && C.guide.coinBonus) || 0.12) + (stars >= 5 ? 0.10 : 0.04))).toFixed(3);
    const kinshipBonus = +((((C.guide && C.guide.kinshipBonus) || 0.10) + (stars >= 5 ? 0.08 : 0.03))).toFixed(3);
    const buff = dishBuffOf(R.dish.id, R.c, { kitchen: R.rigKey, stars, potency });
    C.result = {
      dishId: R.dish.id,
      kitchen: R.rigKey,
      stars,
      starText: starRow(stars),
      titleZh: craftTierTitle(overall),
      overall,
      potency,
      premiumMul,
      coinBonus,
      kinshipBonus,
      metrics: { ...C.metrics },
      buff,
      perfectMatch: !!(C.guide && C.guide.perfectMatch),
      freshnessLabel: C.guide && C.guide.freshness ? C.guide.freshness.labelZh : freshnessOf(R.c).labelZh
    };
    R.craftResult = C.result;
    if (R.c && typeof R.c === 'object') {
      R.c.cookResult = C.result;
      R.c.cookStars = stars;
      R.c.cookBuff = buff;
      R.c.cookFlavorPremiumMul = premiumMul;
      R.c.cookCoinBonus = coinBonus;
      R.c.cookKinshipBonus = kinshipBonus;
    }
    try { bus.emit('cook-finished', C.result); } catch (_) { /* no listener */ }
    return C.result;
  }
  function resetCraftSession() {
    const keepMode = R.craft && R.craft.mode ? R.craft.mode : 'assist';
    const guide = R.dish ? dishAffinityOf(R.dish, R.c, { kitchen: R.rigKey, look: lookOf(R.c) }) : null;
    const fresh = guide && guide.freshness ? guide.freshness : freshnessOf(R.c);
    R.fastPath = cookFastPath(engine, engine.quality);
    R.craft = {
      mode: keepMode,
      sessionKey: `${R.rigKey || 'prep'}:${R.dish ? R.dish.id : 'none'}:${R.c && R.c.id ? R.c.id : 'catch'}:${R.c && R.c.q != null ? R.c.q : 'q'}`,
      timeline: R.dish && R.station ? buildCraftTimeline(R.station, R.dish) : [],
      stageKey: 'idle',
      stage: null,
      guide,
      freshness: fresh,
      input: { down: false, tap: false, spaceDown: false },
      knife: { hits: 0, quality: 0, cursor: 0.5 },
      fire: { heat: 0.52, sweet: 0, score: 0.8, zone: guide && guide.perfectMatch ? [0.50, 0.70] : [0.46, 0.66], audioT: 0 },
      finish: { done: false, quality: 0, cursor: 0.5 },
      metrics: {
        knife: 82,
        fire: 80,
        freshness: Math.min(100, Math.round(fresh.score + (guide && guide.perfectMatch ? 4 : 0))),
        aroma: 80
      },
      feedback: '',
      feedbackColor: '#7f633e',
      feedbackT: 0
    };
  }
  function injectDoneTastingBadge(res = null) {
    if (typeof document === 'undefined') return;
    const card = document.querySelector('#cookui.done .cook-reward-card, #cookui.cook-done-panel .cook-reward-card');
    if (!card) return;
    const view = res || (R.craft && R.craft.result) || buildCraftResult();
    if (!view) return;
    const prev = card.querySelector('.cook-tasting-badge');
    if (prev) prev.remove();
    const zh = !(profile && profile.settings && profile.settings.lang === 'en');
    const m = view.metrics || { knife: 84, fire: 84, freshness: 88, aroma: 84 };
    const badge = document.createElement('div');
    badge.className = 'cook-tasting-badge';
    const lead = document.createElement('span');
    lead.className = 'cook-tasting-lead';
    lead.textContent = zh
      ? `★ ${view.stars >= 5 ? '五星出锅' : '四星出锅'} · 综合 ${view.overall} 分`
      : `★ ${view.stars}-Star Dish · Score ${view.overall}`;
    const sub = document.createElement('span');
    sub.className = 'cook-tasting-sub';
    sub.textContent = zh
      ? `刀工 ${Math.round(m.knife)} · 火候 ${Math.round(m.fire)} · 鲜度 ${Math.round(m.freshness)} · 色香 ${Math.round(m.aroma)}`
      : `Knife ${Math.round(m.knife)} · Heat ${Math.round(m.fire)} · Fresh ${Math.round(m.freshness)} · Aroma ${Math.round(m.aroma)}`;
    badge.append(lead, sub);
    const acts = card.querySelector('.cr-acts');
    if (acts) card.insertBefore(badge, acts);
    else card.appendChild(badge);
  }
  const offCookDone = bus.on('cook-done', (_k, _c, _d, res) => {
    HUD.root.style.display = 'none';
    const r = res || (R.craft && R.craft.result);
    if (typeof queueMicrotask === 'function') queueMicrotask(() => injectDoneTastingBadge(r));
    else Promise.resolve().then(() => injectDoneTastingBadge(r));
  });
  function syncMetricPill(pill, label, value) {
    if (!pill) return;
    const n = Math.max(0, Math.min(100, Math.round(value)));
    const lbl = pill.querySelector('[data-role="m-label"]');
    const val = pill.querySelector('b');
    if (lbl && lbl.textContent !== label) lbl.textContent = label;
    if (val) val.textContent = `${n}`;
  }
  function updateCookHud() {
    const C = R.craft;
    if (!C || !R.dish) return;
    const zh = !(profile && profile.settings && profile.settings.lang === 'en');
    const stage = C.stage;
    const stageKey = stage ? stage.key : 'idle';
    if (HUD.chefBadge) {
      HUD.chefBadge.textContent = zh
        ? (C.mode === 'auto' ? '名厨掌勺' : stageKey === 'fire' ? '文武火候台' : stageKey === 'finish' ? '滚油封香台' : '名厨案台')
        : (C.mode === 'auto' ? 'Master Chef' : stageKey === 'fire' ? 'Wok Heat' : stageKey === 'finish' ? 'Sizzle Seal' : 'Chef Station');
    }
    HUD.assistBtn.dataset.active = C.mode === 'assist' ? '1' : '0';
    HUD.autoBtn.dataset.active = C.mode === 'auto' ? '1' : '0';
    HUD.assistBtn.textContent = zh ? '顺手提鲜' : 'Chef Assist';
    HUD.autoBtn.textContent = zh ? '主厨代劳' : 'Auto Cook';
    if (HUD.skipBtn) HUD.skipBtn.textContent = zh ? '直接出锅 ›' : 'Skip ›';
    HUD.stageTitle.textContent = stage
      ? (zh ? stage.titleZh : (stageKey === 'knife' ? 'Stage 1 · Knife Score' : stageKey === 'fire' ? 'Stage 2 · Wok Heat' : 'Stage 3 · Hot Oil Seal'))
      : (zh ? '收汁装盘中' : 'Plating Dish');
    HUD.stagePrompt.textContent = stage
      ? (zh ? stage.promptZh : (stageKey === 'fire' ? 'Hold Space or button to raise heat into the jade sweet zone.' : 'Tap Space or button inside the jade sweet zone.'))
      : (zh ? '火候已足，主厨正在利落收汁装盘。' : 'Finishing glaze and plating.');
    const defaultFb = C.mode === 'auto'
      ? (zh ? '主厨代劳掌勺中，保底四星稳出' : 'Chef auto-tending — 4-star floor guaranteed')
      : (zh ? '顺手点按或空格即可提鲜，不操作也稳出' : 'Tap/hold Space to boost flavor — 4-star floor');
    HUD.feedback.textContent = C.feedbackT > 0 ? C.feedback : defaultFb;
    HUD.feedback.style.color = C.feedbackT > 0 ? (C.feedbackColor || '#6e4b1f') : '#4e3d28';
    HUD.tipRight.textContent = stageKey === 'fire'
      ? (zh ? '甜区越久火候越稳' : 'Stay in jade zone')
      : (zh ? '踩中甜区冲五星' : 'Hit jade zone for 5★');
    HUD.cta.textContent = stageKey === 'fire'
      ? (C.mode === 'auto' ? (zh ? '主厨稳火中' : 'Chef Tending') : (C.input.down ? (zh ? '松手稳火 (空格)' : 'Release (Space)') : (zh ? '按住控火 (空格)' : 'Hold Heat (Space)')))
      : stageKey === 'finish'
        ? (C.finish.done ? (zh ? '滚油已封香 ✓' : 'Aroma Sealed ✓') : (C.mode === 'auto' ? (zh ? '主厨封香中' : 'Chef Sealing') : (zh ? '一泼封香 (空格)' : 'Splash Oil (Space)')))
        : stageKey === 'knife'
          ? (C.mode === 'auto' ? (zh ? '主厨运刀中' : 'Chef Slicing') : (zh ? '轻点落刀 (空格)' : 'Tap to Slice (Space)'))
          : (zh ? '收汁装盘中…' : 'Plating…');
    HUD.timingMeter.style.display = stageKey !== 'fire' ? 'block' : 'none';
    HUD.heatMeter.style.display = stageKey === 'fire' ? 'block' : 'none';
    if (stageKey === 'fire') {
      const z0 = (C.fire.zone[0] || 0.5) * 100;
      const z1 = (C.fire.zone[1] || 0.7) * 100;
      HUD.heatZone.style.left = `${z0}%`;
      HUD.heatZone.style.width = `${Math.max(4, z1 - z0)}%`;
      HUD.heatFill.style.width = `${Math.max(4, C.fire.heat * 100)}%`;
      HUD.heatCursor.style.left = `${Math.max(0, Math.min(96, C.fire.heat * 100 - 2))}%`;
    } else {
      const cursor = stageKey === 'finish' ? C.finish.cursor : C.knife.cursor;
      HUD.timingZone.style.left = '46%';
      HUD.timingZone.style.width = '14%';
      HUD.timingCursor.style.left = `${Math.max(0, Math.min(96, cursor * 100 - 2))}%`;
    }
    const labels = zh ? ['刀工', '火候', '鲜度', '色香'] : ['Knife', 'Heat', 'Fresh', 'Aroma'];
    const vals = [C.metrics.knife, C.metrics.fire, C.metrics.freshness, C.metrics.aroma];
    HUD.metricCards.forEach((pill, i) => syncMetricPill(pill, labels[i], vals[i]));
  }
  function syncHud() {
    if ((!pass.enabled && !R.warmingPass) || !R.active || R.state !== 'cook') {
      HUD.root.style.display = 'none';
      return;
    }
    HUD.root.style.display = 'block';
    updateCookHud();
  }
  function updateCraft(dt) {
    if ((R.state !== 'cook' && R.state !== 'done') || !R.station || !R.dish) { syncHud(); return; }
    if (!R.craft || R.craft.sessionKey !== `${R.rigKey}:${R.dish.id}:${R.c && R.c.id ? R.c.id : 'catch'}:${R.c && R.c.q != null ? R.c.q : 'q'}`) resetCraftSession();
    if (R.state === 'done') {
      buildCraftResult();
      syncHud();
      return;
    }
    const C = R.craft;
    const stage = C.timeline.find((s) => R.t >= s.start && R.t < s.end) || null;
    if (stage && stage.key !== C.stageKey) {
      C.stage = stage;
      C.stageKey = stage.key;
      setCraftPulse(stage.titleZh, stage.key === 'fire' ? '#a6541e' : '#5e4526');
      try {
        if (stage.key === 'fire') sfx.cookSizzle && sfx.cookSizzle(0.46);
        else if (stage.key === 'finish') sfx.cookSizzle && sfx.cookSizzle(0.40);
      } catch (_) { /* no audio */ }
    } else if (!stage) {
      C.stage = null;
      C.stageKey = 'idle';
    }
    const tap = consumeCraftTap();
    let warmBoost = 0;
    steam.material.uniforms.uOpacity.value = 1.0;
    if (stage && stage.key === 'knife') {
      C.knife.cursor = 0.5 + 0.34 * Math.sin((R.t - stage.start) * 5.2 + ((R.item && R.item.len) || 0.3) * 3.1);
      if (tap) {
        const q = clamp(1 - Math.abs(C.knife.cursor - 0.53) / 0.11);
        C.knife.hits++;
        C.knife.quality = Math.max(C.knife.quality, q);
        try { sfx.cookSlice && sfx.cookSlice(0.42 + q * 0.72); } catch (_) { /* no audio */ }
        if (q > 0.82) setCraftPulse('刀工如神 · 薄如蝉翼', '#7c5210');
        else if (q > 0.45) setCraftPulse('刀路稳准，纹理开花', '#1b6b57');
        else setCraftPulse('主厨轻轻收刀，保住了鱼身纹理', '#6e4b1f');
      }
      const autoFloor = C.mode === 'auto' ? 84 : 80;
      C.metrics.knife = Math.max(autoFloor, Math.min(100, Math.round(autoFloor + C.knife.hits * 3 + C.knife.quality * 16)));
      C.metrics.aroma = Math.max(C.metrics.aroma, 78 + Math.round(C.knife.quality * 6));
    } else if (stage && stage.key === 'fire') {
      const wave = Math.sin((R.t - stage.start) * 1.05) * 0.025;
      C.fire.zone = [stage.zone[0] + wave, stage.zone[1] + wave];
      C.fire.heat += (C.mode === 'auto' ? 0 : (C.input.down ? dt * 0.46 : -dt * 0.18));
      C.fire.heat = damp(C.fire.heat, (C.fire.zone[0] + C.fire.zone[1]) * 0.5 - (C.mode === 'auto' ? 0.02 : 0.04), C.mode === 'auto' ? 3.2 : 1.2, dt);
      C.fire.heat = clamp(C.fire.heat, 0.08, 0.96);
      const mid = (C.fire.zone[0] + C.fire.zone[1]) * 0.5;
      const width = Math.max(0.04, (C.fire.zone[1] - C.fire.zone[0]) * 0.7);
      const fit = clamp(1 - Math.abs(C.fire.heat - mid) / width);
      C.fire.sweet += fit * dt;
      const span = Math.max(0.01, stage.end - stage.start);
      const autoFloor = C.mode === 'auto' ? 84 : 80;
      const penalty = Math.max(0, C.fire.heat - C.fire.zone[1]) + Math.max(0, C.fire.zone[0] - C.fire.heat);
      C.metrics.fire = Math.max(autoFloor, Math.min(100, Math.round(autoFloor + Math.min(14, (C.fire.sweet / span) * 17) - penalty * 26)));
      C.metrics.aroma = Math.max(80, Math.min(100, Math.round(80 + fit * 12 + (C.metrics.knife - 80) * 0.18)));
      warmBoost = 0.02 + fit * 0.06 + (C.input.down ? 0.01 : 0);
      steam.material.uniforms.uOpacity.value = 1.04 + fit * 0.35;
      C.fire.audioT = Math.max(0, (C.fire.audioT || 0) - dt);
      if ((C.input.down || fit > 0.86) && (C.fire.audioT || 0) <= 0) {
        try { sfx.cookSizzle && sfx.cookSizzle(0.34 + fit * 0.52 + (C.input.down ? 0.08 : 0)); } catch (_) { /* no audio */ }
        C.fire.audioT = fit > 0.82 ? 0.16 : 0.26;
      }
      if (Math.random() < dt * (10 + fit * 18)) emitCraftAroma(0.55 + fit * 0.7, fit > 0.72 ? 0xfff0da : 0xe9ddd0);
      if (fit > 0.84 && Math.random() < dt * 8) finishSpark.spawn(craftFocus().x + rand(-0.02, 0.02), craftFocus().y + 0.03, craftFocus().z + rand(-0.02, 0.02), 0.002, { burst: 0.08, floor: craftFocus().y + 0.01 });
    } else if (stage && stage.key === 'finish') {
      C.finish.cursor = 0.5 + 0.36 * Math.sin((R.t - stage.start) * 7.1 + 1.1);
      if (tap && !C.finish.done) {
        C.finish.done = true;
        C.finish.quality = clamp(1 - Math.abs(C.finish.cursor - 0.53) / 0.10);
        try { sfx.cookSizzle && sfx.cookSizzle(0.55 + C.finish.quality * 0.65); } catch (_) { /* no audio */ }
        if (C.finish.quality > 0.84) setCraftPulse('滚油封香 · 满堂回甘', '#7c5210');
        else if (C.finish.quality > 0.45) setCraftPulse('香气立起，主厨稳稳收尾', '#1b6b57');
        else setCraftPulse('主厨代劳封香，稳稳装盘', '#6e4b1f');
        emitOilBurst(0.75 + C.finish.quality * 0.9);
      }
      const autoFloor = C.mode === 'auto' ? 84 : 80;
      C.metrics.aroma = Math.max(autoFloor, Math.min(100, Math.round(autoFloor + C.finish.quality * 18 + Math.max(0, C.metrics.fire - 82) * 0.22)));
    }
    if (!stage && C.timeline.length && R.t > C.timeline[C.timeline.length - 1].end) buildCraftResult();
    if (C.feedbackT > 0) C.feedbackT = Math.max(0, C.feedbackT - dt);
    pass.compMat.uniforms.uWarm.value = (R.lookWarm || 0) + warmBoost;
    syncHud();
  }
  craftHud.addEventListener('pointerdown', (ev) => {
    const btn = ev.target.closest('[data-cook-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-cook-action');
    if (action === 'stage-press') {
      ev.preventDefault();
      if (R.craft && R.state === 'cook') { R.craft.input.tap = true; R.craft.input.down = true; }
    }
  });
  craftHud.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-cook-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-cook-action');
    if (action === 'assist') {
      if (R.craft) { R.craft.mode = 'assist'; setCraftPulse('主厨提点在侧，顺手即可提鲜。', '#1b6b57'); updateCookHud(); }
    } else if (action === 'auto') {
      if (R.craft) { R.craft.mode = 'auto'; R.craft.input.down = false; setCraftPulse('主厨代劳接手，保底四星稳出。', '#6e4b1f'); updateCookHud(); }
    } else if (action === 'skip-to-done') {
      ev.preventDefault();
      if (R.state === 'cook') {
        if (R.craft) R.craft.input.down = false;
        R.t = Math.max(R.t, (R.station && R.station.duration ? R.station.duration - 0.05 : 16));
        setCraftPulse('主厨利落收汁，即刻出锅装盘！', '#1b6b57');
        updateCookHud();
      }
    }
  });
  const onCraftPointerUp = () => { if (R.craft) R.craft.input.down = false; };
  const onCraftKeyDown = (ev) => {
    if (ev.code !== 'Space') return;
    if (ev.repeat) { ev.preventDefault(); return; }
    if (R.state !== 'cook' || !pass.enabled) return;
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    ev.preventDefault();
    if (R.craft) {
      R.craft.input.tap = true;
      R.craft.input.down = true;
      R.craft.input.spaceDown = true;
    }
  };
  const onCraftKeyUp = (ev) => {
    if (ev.code !== 'Space') return;
    if (R.craft) { R.craft.input.down = false; R.craft.input.spaceDown = false; }
  };
  window.addEventListener('pointerup', onCraftPointerUp, true);
  window.addEventListener('pointercancel', onCraftPointerUp, true);
  window.addEventListener('keydown', onCraftKeyDown, true);
  window.addEventListener('keyup', onCraftKeyUp, true);

  function setLook(name) {
    const baseL = LOOK[name] || LOOK.prep;
    const L = CULINARY_LOOK[name] ? { ...baseL, ...CULINARY_LOOK[name] } : { ...baseL, ...CULINARY_LOOK.prep };
    R.lookState = L;
    key.color.setHex(L.key[0]);
    key.position.set(...L.key[2]); key.target.position.set(0.08, 0.02, 0.06);
    key.intensity = L.key[1] * key.position.distanceToSquared(key.target.position);
    key.angle = L.keyAngle || 0.56;
    fill.color.setHex(L.fill[0]); fill.intensity = L.fill[1];
    rim.color.setHex(L.rim[0]); rim.intensity = L.rim[1];
    kicker.color.setHex(L.key[0]); kicker.intensity = (L.rim[1] || 1.0) * 0.34;
    hemi.color.setHex(L.hemi[0]); hemi.groundColor.setHex(L.hemi[1]); hemi.intensity = L.hemi[2];
    const probe = probeFor(name, engine.renderer, L.env);
    scene.environment = probe || env;
    R.exposure = L.exposure || 0.95;
    R.lookWarm = L.warm || 0.05;
    steam.material.uniforms.uTint.value.setHex(L.steam);
    pass.compMat.uniforms.uWarm.value = R.lookWarm;
  }

  function clearStation() {
    arms.reset();
    pass.softObjects = sharedSoftObjects;
    if (R.station) { scene.remove(R.station.group); disposeStation(R.station.group); R.station = null; R.rigKey = null; }
    if (R.item) { scene.remove(R.item.pivot); disposeStation(R.item.pivot); R.item = null; }
    if (R.parts) { for (const p of R.parts) { if (p.pivot.parent) p.pivot.parent.remove(p.pivot); disposeStation(p.pivot); } R.parts = null; }
    resetDoneHero();
    steam.clear(); drips.clear(); finishSpark.clear();
  }

  /* A station: the room of the chosen kitchen, the catch, and the recipe of the chosen dish.
     key2 is the kitchen (or 'prep' for the pick screen); dishId one of DISHES (dishes_slimshi),
     or the kitchen's first dish for this catch. */
  function build(key2, c, dishId = null) {
    prepping.style.display = 'none';
    clearStation();
    let F = makeFish(c);
    let st, dish = null;
    if (key2 === 'prep') st = kitchenPrep(F.len, F);
    else {
      dish = (dishId && DISH[dishId]) || defaultDish(c, key2, F.look);
      /* A shellfish dish needs that animal: the picker only ever offers a dish the catch suits,
         but a direct call (the probe, a saved dish id) may not — rebuild the catch as the animal
         the dish is made of rather than hand the recipe a fish it cannot work on. */
      if (dish) {
        const want = SEAFOOD_FOR[dish.recipe];
        if (want && F.look !== want) { scene.remove(F.pivot); disposeStation(F.pivot); F = makeFish(c, { lookOverride: want }); }
      }
      const rk = dish ? dish.recipe : key2;
      const mk = RECIPES[rk] ? (L, FI) => RECIPES[rk](L, FI, KIT, key2, dish) : (RIG[rk] || RIG[key2] || kitchenPrep);
      st = mk(F.len, F);
    }
    scene.add(st.group);
    scene.add(F.pivot);
    pass.softObjects = [
      ...sharedSoftObjects,
      ...(st.tickers || []).map((fx) => fx.mesh),
      ...(st.extraFx || []).map((fx) => fx.points)
    ];
    R.station = st; R.rigKey = key2; R.item = F; R.dish = dish;
    // the hands come in over this station's boards and irons, not only over the counter
    arms.setFloor(stationSurf(st));
    R.parts = st.parts || null;
    st.init(F);
    setLook(st.look);
    resetCraftSession();
    R.t = 0; R.orbit = 0; R.orbitV = 0;
    applyCam(0, 0);
    syncHud(true);
    return st;
  }

  const X = {
    get F() { return R.item; },
    steam, drips, hands: HANDS, HP,
    extra(i) { return (R.station && R.station.extraFx && R.station.extraFx[i]) || drips; }
  };

  const _look = V3(), _pos = V3(), _f = V3();
  const armCam = new THREE.PerspectiveCamera();
  function applyCam(t, dt) {
    const st = R.station;
    if (!st) return;
    const L = R.item ? R.item.len : 0.4;
    const Z = clamp(Math.pow(L / 0.45, 0.6), 0.75, 1.55) * 1.5;
    const hero = R.doneHero && R.doneHero.active ? R.doneHero : null;
    let at = crSample(st.keys, t, 'at');
    let az = THREE.MathUtils.degToRad(crSample(st.keys, t, 'az') + drift(t, 1.3) * 1.2) + R.orbit;
    let el = THREE.MathUtils.degToRad(crSample(st.keys, t, 'el') + drift(t, 4.1) * 0.8);
    let d = crSample(st.keys, t, 'd') * Z;
    let fov = crSample(st.keys, t, 'fov');
    // a fixed debug view (probe --cam az,el,d,fov[,x,y,z])
    if (R.debugCam && !R.armPass) {
      const c = R.debugCam;
      az = THREE.MathUtils.degToRad(c[0]); el = THREE.MathUtils.degToRad(c[1]); d = c[2]; fov = c[3];
      if (c.length >= 7) at = [c[4], c[5], c[6]];
    }
    if (hero) {
      const orbit = THREE.MathUtils.degToRad(hero.orbitDeg || 0) * Math.sin(hero.t * 0.75 + 0.55);
      const base = hero.focus || craftFocus();
      const poseLook = R.item && R.item.c ? wholeFishPose(R.item.c, R.dish && R.dish.recipe === 'songshu' ? 'squirrel' : (R.rigKey === 'niuti' ? 'braise' : 'whole')) : { plateShift: 0.024 };
      at = [base.x + (poseLook.plateShift || 0.024), base.y + 0.020, base.z];
      az = THREE.MathUtils.degToRad(-8) + orbit;
      el = THREE.MathUtils.degToRad(40 - 4 * hero.dolly);
      d = lerp(d, 0.52 * Z, hero.dolly);
      fov = lerp(fov, 29.5, hero.dolly);
      const rimBoost = hero.rim || 0;
      const ls = R.lookState || CULINARY_LOOK.prep;
      key.color.setHex(0xffd5a2);
      rim.color.setHex(0xffc672);
      key.position.set(0.18, 1.40, 0.40);
      key.target.position.set(base.x + 0.03, base.y + 0.01, base.z);
      key.intensity = (ls.key[1] || 3.3) * key.position.distanceToSquared(key.target.position) * lerp(1, 1.12, rimBoost);
      rim.intensity = lerp(ls.rim[1] || 1.1, 1.85, rimBoost);
      kicker.intensity = lerp((ls.rim[1] || 1.1) * 0.34, 0.72, rimBoost);
      R.lookWarm = lerp(ls.warm || 0.05, 0.11, rimBoost);
      pass.compMat.uniforms.uWarm.value = R.lookWarm;
    }
    _look.set(at[0], at[1], at[2]);
    // a handheld operator: slow drift, a breath, never a shake
    _look.x += drift(t * 0.8, 7.7) * 0.003; _look.y += drift(t * 0.7, 2.2) * 0.002;
    _pos.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(_look);
    camera.position.copy(_pos);
    camera.lookAt(_look);
    camera.rotateZ(drift(t * 0.6, 9.9) * 0.004);
    camera.aspect = engine.width / Math.max(1, engine.height);
    // portrait screens: widen the lens rather than lose the subject
    const portraitBoost = camera.aspect < 1 ? (1 / camera.aspect) * 0.75 : 1;
    camera.fov = fov * Math.max(1, portraitBoost);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // focus: the subject of the moment, eased so focus pulls instead of jumping
    const f = st.focus(t);
    if (!R.focusP) R.focusP = f.clone(); else R.focusP.lerp(f, 1 - Math.exp(-(dt || 0) * 2.2));
    if (!dt) R.focusP.copy(f);
    _f.copy(R.focusP).project(camera);
    pass.focus.set(clamp(_f.x * 0.5 + 0.5, 0.1, 0.9), clamp(_f.y * 0.5 + 0.5, 0.1, 0.9));
    // the hero frame: the dish stays sharp from edge to edge, the room only goes soft
    const endHero = smooth(st.duration - 2.2, st.duration - 0.2, t);
    const doneHero = hero ? Math.max(hero.dolly || 0, hero.rim || 0) : 0;
    pass.dof = lerp(1, 0.4, Math.max(endHero, doneHero));
    pass.r0 = lerp(0.16, 0.42, Math.max(endHero, doneHero));
  }

  // ---------------------------------------------------------------- public API

  /* NOTHING GOES THROUGH THE COUNTER OR THE BOARD. A tool's place is set by the recipe from a
     contact point on the food; its far end (a knife's heel, a spider's basket, a brush's
     handle) is wherever the turn puts it, and it went through the wood. After every recipe
     frame each tool is held, by its own lowest points, above the counter (y = 0) and above any
     cutting board under it — and the hand on it is moved with it, so the grip stays exact. A
     tool flagged userData.noClamp (a cleaver mid-chop) is left to its recipe. */
  /* the flat tops in a station a tool or a knuckle may rest on but never sink into: the counter
     (y = 0), every cutting board and every griddle iron, by their own footprints */
  function stationSurf(st) {
    if (st._surf) return st._surf;
    const boards = [];
    st.group.traverse((o) => { if ((o.name === 'cuttingBoard' || o.name === 'griddle') && o.userData.top) boards.push(o); });
    st._surf = (x, z) => {
      let y = 0;
      for (const b of boards) {
        const w = (b.userData.w || 0.4) * 0.5 + 0.003, d = (b.userData.d || 0.26) * 0.5 + 0.003;
        if (Math.abs(x - b.position.x) <= w && Math.abs(z - b.position.z) <= d) y = Math.max(y, b.position.y + b.userData.top);
      }
      return y;
    };
    return st._surf;
  }
  function clampTools(st) {
    if (!st._clamp) {
      const tools = [];
      st.group.traverse((o) => { if (o.userData && o.userData.handle && !o.userData.noClamp) tools.push(o); });
      st._clamp = { tools };
    }
    const surf = stationSurf(st);
    const F = R.item;
    for (const t of st._clamp.tools) {
      if (!t.visible || !t.parent) continue;
      let w = 0, side = null;
      for (const sd of ['R', 'L']) if (HANDS.held[sd] === t) { w = HANDS.heldW[sd]; side = sd; }
      /* A cutter on its way to the work or back from it travels over the food, never through
         it: while it is in the hand but not yet cutting (w short of 1) the fish's top is part
         of the surface it is held above. The clearance fades out over the last quarter of
         the reach, so the blade arrives at its cut without a jump. */
      const cutter = t.userData.handle.kind === 'knife' || (t.userData.cut || 0) > 0.0015;
      let s2 = surf;
      if (cutter && side && w > 0.001 && w < 0.999 && F && F.topWorld) {
        const fade = 1 - smooth(0.72, 0.98, w);
        s2 = (x, z) => { const y = surf(x, z), f = F.topWorld(x, z); return f == null ? y : Math.max(y, y + (f + 0.004 - y) * fade); };
      }
      const lift = liftOverSurface(t, s2, 0.0006);
      if (lift > 0 && side) arms[side].want.m.elements[13] += lift;
    }
  }

  /* ---- the kitchen's own assets, fetched when they are first needed ---- */
  let procTexWarmed = false;
  function warmProceduralCookSurfaces() {
    if (procTexWarmed || typeof window === 'undefined') return;
    procTexWarmed = true;
    const keys = Object.keys(T);
    const probeStyles = ['prep', 'siji', 'jiahua', 'niuti', 'taomilao'];
    const seedFish = ['crucian', 'mandarin', 'bass', 'carp'];
    let idx = 0;
    let pIdx = 0;
    let pasteDone = false;
    let fIdx = 0;
    const step = () => {
      if (idx < keys.length) {
        try { T[keys[idx++]](); } catch (_) {}
        window.requestAnimationFrame(step);
        return;
      }
      if (!pasteDone) {
        pasteDone = true;
        try { chilliPasteMaps(); } catch (_) {}
        window.requestAnimationFrame(step);
        return;
      }
      if (pIdx < probeStyles.length) {
        const st = probeStyles[pIdx++];
        try {
          const baseL = LOOK[st] || LOOK.prep;
          const L = CULINARY_LOOK[st] ? { ...baseL, ...CULINARY_LOOK[st] } : { ...baseL, ...CULINARY_LOOK.prep };
          probeFor(st, engine.renderer, L.env);
        } catch (_) {}
        window.requestAnimationFrame(step);
        return;
      }
      if (fIdx < seedFish.length) {
        try {
          const dummy = makeFish({ id: seedFish[fIdx++], kind: 'fish', lengthCm: 38, weightKg: 1 });
          disposeStation(dummy.pivot);
        } catch (_) {}
        if (fIdx < seedFish.length) window.requestAnimationFrame(step);
      }
    };
    window.requestAnimationFrame(step);
  }

  R.assetsReady = () => cookAssetsReady() && (!cookHandsEnabled() || arms.loaded);
  let assetsPromise = null;
  function loadKitchen() {
    if (!assetsPromise) {
      R.prep = { t: 0, state: 'loading' };
      const jobs = [preloadCookAssets()];
      if (cookHandsEnabled()) jobs.push(preloadChefHands(), arms.ensureLoaded());
      const fullLoad = Promise.all(jobs).then(() => {
        warmProceduralCookSurfaces();
        R.prep = { t: R.prep ? R.prep.t : 0, state: 'ready' };
        if (R.state === 'choose' && R.c) {
          try { build('prep', R.c); R.state = 'choose'; syncHud(); } catch (_) { /* keep current */ }
        }
        return R;
      }).catch(() => { R.prep = { t: R.prep ? R.prep.t : 0, state: 'ready' }; return R; });
      assetsPromise = Promise.race([
        fullLoad,
        new Promise((resolve) => setTimeout(() => { R.prep = { t: R.prep ? R.prep.t : 0, state: 'ready' }; resolve(R); }, 1800))
      ]);
    }
    return assetsPromise;
  }
  /* fetch them once the player has been in the world a few seconds, so a cook later in the
     session never waits; the title screen never asks. The clock starts on the first frame the
     kitchen pass is updated in play, not at module creation. */
  R.prefetch = () => { if (!assetsPromise) loadKitchen(); };
  let seenPlay = 0;
  R.noteFrame = (dt) => {
    R.playSecs = (R.playSecs || 0) + dt;
    if (assetsPromise || R.playSecs < 0.45) return;
    R.prefetch();
  };
  let kitchenStageSeq = 0;
  function firePickerReady() {
    /* 2D kitchen picker must not wait on GLB/HDR, shader compile, or the pass fade. */
    if (R.readyFired) return;
    R.readyFired = true;
    if (R.onReady) {
      try { R.onReady(R.c); } catch (_) { /* caller */ }
    }
  }
  function cookFastProbe() {
    return typeof window !== 'undefined' && (
      window.__FIDA_FAST_TEST__ || (window.location && /[?&](manual|probe)\b/.test(window.location.search || ''))
    );
  }
  function launchCuteCookLoader(kitchenReady) {
    if (cookFastProbe()) return;
    const zh = !(profile && profile.settings && profile.settings.lang === 'en');
    const opts = {
      id: 'cook-enter',
      variant: 'cook',
      title: zh ? '正在升起灶火 · 备齐刀俎鲜材…' : 'Lighting Kitchen Hearth · Prepping Fresh Catch…',
      subtitle: zh ? '名厨案板净手迎鲜 · 3D 灶台布景中' : 'Preparing 3D chef pass & fresh fish',
      kicker: 'RIVER KITCHEN',
      minMs: 280
    };
    if (kitchenReady) void showCuteSceneLoader(opts, () => kitchenReady);
    else void showCuteSceneLoader(opts);
  }

  R.show = (c, onReady) => {
    try {
      const zh = !(profile && profile.settings && profile.settings.lang === 'en');
      R.c = c && typeof c === 'object' ? c : { id: 'crucian', kind: 'fish', weightKg: 1, lengthCm: 28, q: 0 };
      R.onReady = onReady || null; R.onDone = null; R.readyFired = false; R.doneFired = false;
      HUD.root.style.display = 'none';
      /* Paint #cookui this call. Defer 3D kitchen/stage so first-open is never blocked. */
      firePickerReady();
      /* Probe/QA: picker-only. 3D is started later by choose()/openPrep, never overlapping hide(). */
      if (cookFastProbe()) return;
      const seq = ++kitchenStageSeq;
      const startKitchenStage = () => {
        if (seq !== kitchenStageSeq || !R.c) return;
        if (R.state === 'cook' || R.state === 'done') return;
        if (!R.assetsReady()) {
          /* the card goes over the swim's own view: the pass stays closed, so there is no black
             frame while the kitchen's files are on their way */
          R.state = 'prep';
          bus.emit('cook-prep', { zh: '正在升起灶火 · 备齐刀俎鲜材…', en: 'Lighting Kitchen Hearth · Prepping Fresh Catch…' });
          R.prep = { t: 0, state: 'loading' };
          const kitchenReady = loadKitchen();
          const slowPrepTimer = setTimeout(() => {
            if (R.state === 'prep' && R.c) {
              if (prepFishBar && prepFishBar.setProgress) {
                prepFishBar.setProgress(
                  0.72,
                  zh ? '正在升起灶火 · 备齐刀俎鲜材…' : 'Lighting Kitchen Hearth · Prepping Fresh Catch…',
                  zh ? '名厨案板净手迎鲜 · 3D 厨房载入中' : 'Loading 3D kitchen & chef stations…'
                );
              }
              prepping.style.display = 'grid';
            }
          }, 1250);
          launchCuteCookLoader(kitchenReady);
          kitchenReady.then(() => {
            clearTimeout(slowPrepTimer);
            if (R.state !== 'prep' || !R.c) return;
            if (prepFishBar && prepFishBar.finish) prepFishBar.finish();
            openPrep(R.onReady);
            // the textures arrived after the prep room may have been built: rebuild it with them
            setTimeout(() => { if (R.state === 'choose') { try { build('prep', R.c); R.state = 'choose'; syncHud(); } catch (_) { /* keep it */ } } }, 60);
          });
          return;
        }
        openPrep(R.onReady);
        launchCuteCookLoader();
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(startKitchenStage);
      else startKitchenStage();
    } catch (e) {
      console.warn('cook: show failed', e);
      R.state = 'idle';
      HUD.root.style.display = 'none';
    }
  };
  let cookCompileSeq = 0;
  function pollMaterialsCompiled(renderer, materials, seq, timeoutMs = 200) {
    if (!materials || materials.size === 0 || !renderer.properties) return Promise.resolve();
    const t0 = performance.now();
    return new Promise((resolve) => {
      const step = () => {
        if (seq !== cookCompileSeq || (performance.now() - t0) >= timeoutMs) {
          materials.clear();
          resolve();
          return;
        }
        materials.forEach((m) => {
          const mp = renderer.properties.get(m);
          const prog = mp && mp.currentProgram;
          if (!prog || typeof prog.isReady !== 'function' || prog.isReady()) {
            materials.delete(m);
          }
        });
        if (materials.size === 0) {
          resolve();
          return;
        }
        setTimeout(step, 8);
      };
      step();
    });
  }

  function enableCookPassAsync() {
    const fastProbe = cookFastProbe();
    if (!fastProbe && engine && engine.renderer && typeof engine.renderer.compile === 'function' && typeof window !== 'undefined') {
      const seq = ++cookCompileSeq;
      R.warmingPass = true;
      pass.enabled = false;
      window.requestAnimationFrame(() => {
        if (seq !== cookCompileSeq || !R.active || R.state === 'idle') return;
        const r = engine.renderer;
        const prevRT = r.getRenderTarget();
        const prevClip = r.localClippingEnabled;
        const prevShadowType = r.shadowMap.type;
        let mats = null;
        try {
          if (pass.w <= 4 || pass.h <= 4) {
            const size = r.getDrawingBufferSize(new THREE.Vector2());
            pass.setSize(Math.max(2, size.x), Math.max(2, size.y));
          }
          r.localClippingEnabled = true;
          if (prevShadowType !== THREE.BasicShadowMap) r.shadowMap.type = THREE.PCFShadowMap;
          r.setRenderTarget(pass.rtScene);
          mats = r.compile(scene, camera);
        } catch (_) {
          mats = null;
        } finally {
          r.setRenderTarget(prevRT);
          r.localClippingEnabled = prevClip;
          r.shadowMap.type = prevShadowType;
        }
        pollMaterialsCompiled(r, mats, seq, 220).then(() => {
          if (seq !== cookCompileSeq) return;
          R.warmingPass = false;
          if (R.active && R.state !== 'idle') {
            pass.enabled = true;
            syncHud();
          }
        });
      });
    } else {
      R.warmingPass = false;
      pass.enabled = true;
    }
  }

  function openPrep(onReady) {
    prepping.style.display = 'none';
    R.state = R.state === 'cook' ? 'cook' : 'choose';
    build('prep', R.c);
    R.onReady = onReady || R.onReady;
    R.state = 'choose';
    R.active = true; R.fading = false;
    pass.amount = Math.min(pass.amount, 0.0);
    enableCookPassAsync();
    bus.emit('cook-prepared', R.c);
    syncHud();
  }

  /* k: the kitchen; dishId: which of its dishes (optional: its first for this catch). A kitchen
     that makes nothing of this catch hands it to the first one that does. */
  R.choose = (k, onDone, dishId = null) => {
    if (!R.c) return;
    if (!COOKS.find((q) => q.key === k)) k = 'siji';
    const look = lookOf(R.c);
    if (dishId && DISH[dishId] && !DISH[dishId].cooks.includes(k)) dishId = null;
    if (!dishesFor(R.c, k, look).length) {
      const other = COOKS.find((q) => dishesFor(R.c, q.key, look).length);
      if (other) k = other.key;
    }
    if (onDone) R.onDone = onDone;
    try {
      build(k, R.c, dishId);
      R.state = 'cook'; R.doneFired = false; R.stepI = -1;
      R.active = true; R.fading = false;
      enableCookPassAsync();
      /* Belt-and-suspenders safety: if R.choose is called directly while #cookui is still in .pick,
         cleanly transition #cookui into the compact top .cooking banner so picker cards never linger. */
      if (typeof document !== 'undefined') {
        const cookUi = document.getElementById('cookui');
        if (cookUi && cookUi.classList.contains('pick')) {
          const zh = !(profile && profile.settings && profile.settings.lang === 'en');
          const fishZh = speciesLabel(R.c, 'zh'), fishEn = speciesLabel(R.c, 'en');
          const ck = COOKS.find((q) => q.key === k) || COOKS[0];
          const dTitle = R.dish ? dishName(R.dish, R.c, zh ? 'zh' : 'en', fishZh, fishEn, look) : (zh ? ck.zh : ck.en);
          cookUi.className = 'cooking';
          cookUi.innerHTML = '';
          const nowEl = document.createElement('div');
          nowEl.className = 'now';
          nowEl.textContent = dTitle;
          const byEl = document.createElement('span');
          byEl.className = 'by';
          byEl.textContent = zh ? ck.zh : ck.en;
          const stEl = document.createElement('span');
          stEl.className = 'st';
          stEl.textContent = '★'.repeat(ck.stars || 4);
          nowEl.append(byEl, stEl);
          const stepEl = document.createElement('div');
          stepEl.className = 'step';
          cookUi.append(nowEl, stepEl);
          const hudEl = document.getElementById('hud');
          if (hudEl) hudEl.classList.add('cooking');
        }
      }
      syncHud();
      if (!cookFastProbe()) {
        const zh = !(profile && profile.settings && profile.settings.lang === 'en');
        const ck = COOKS.find((q) => q.key === k) || COOKS[0];
        const fishZh = speciesLabel(R.c, 'zh'), fishEn = speciesLabel(R.c, 'en');
        const dTitle = R.dish ? dishName(R.dish, R.c, zh ? 'zh' : 'en', fishZh, fishEn, look) : (zh ? ck.zh : ck.en);
        void showCuteSceneLoader({
          id: 'cook-dish',
          variant: 'cook',
          title: zh ? '正在升起灶火 · 备齐刀俎鲜材…' : 'Stoking Hearth Fire · Preparing Dish Station…',
          subtitle: zh ? `${ck.zh} · ${dTitle}` : `${ck.en} · ${dTitle}`,
          kicker: 'CHEF STATION',
          minMs: 260
        });
      }
    } catch (e) {
      console.warn('cook: choose failed', e);
    }
  };
  /* what the picker needs: the kitchens and dishes that suit this catch */
  R.dishesFor = (c, k) => dishesFor(c || R.c, k, lookOf(c || R.c));
  R.cooksFor = (c) => COOKS.filter((q) => dishesFor(c || R.c, q.key, lookOf(c || R.c)).length).map((q) => q.key);
    R.dishBuffOf = (dishId = null, c = null, opts = {}) => {
      const craft = R.craft && R.craft.result;
      return dishBuffOf(dishId || (R.dish && R.dish.id), c || R.c, {
        kitchen: R.rigKey,
        stars: opts.stars != null ? opts.stars : (craft ? craft.stars : undefined),
        potency: opts.potency != null ? opts.potency : (craft ? craft.potency : undefined),
        ...opts
      });
    };

  R.hide = () => {
    kitchenStageSeq++;
    cookCompileSeq++;
    R.warmingPass = false;
    prepping.style.display = 'none';
    dismissAllSceneLoaders();
    R.active = false;
    R.fading = false;
    R.state = 'idle';
    R.c = null;
    pass.enabled = false;
    pass.amount = 0;
    try { clearStation(); } catch (e) { console.warn('cook hide clearStation', e); }
    syncHud();
  };

  R.update = (dt, inp) => {
    // while the kitchen is not on screen, count the seconds of play and fetch the assets
    if (!pass.enabled && !R.warmingPass) { R.noteFrame(Math.min(0.05, dt || 0.016)); return; }
    if (R.warmingPass) return;
    dt = Math.min(0.05, Math.max(0.0005, dt || 0.016));
    // Flush any pending async high-res custom kitchen/food PBR maps while in #cook
    flushCustomTexDecodeWork({ budgetMs: 4, maxTasks: 4 });
    flushDeferredCustomTexMutations(8);
    flushCustomTexGPU(engine.renderer, 8);
    /* the preparation screen: the pass stays closed until the kitchen exists, so the frame
       behind the card is the live world, not black */
    if (R.state === 'prep' && !R.station) { R.prep = R.prep || { t: 0 }; R.prep.t += dt; syncHud(); return; }
    pass.amount = damp(pass.amount, R.active ? 1 : 0, R.active ? 3.2 : 6, dt);
    /* the kitchen has its own film speed: the swim's exposure follows the sun (half at noon,
       more than double at night), which would make the same dish bright at noon and grey at
       dusk. The sky sets the swim's value every frame before this runs; blend toward ours. */
    {
      const r = engine.renderer;
      r.toneMappingExposure = lerp(r.toneMappingExposure, R.exposure || 1, pass.amount);
    }
    pass.compMat.uniforms.uTime.value += dt;
    {
      const su = steam.material.uniforms;
      su.uKeyDir.value.copy(key.position).normalize();
      su.uKeyCol.value.copy(key.color).multiplyScalar(0.45 + 0.3 * key.intensity);
    }
    if (!R.active) {
      if (pass.amount < 0.02) { pass.enabled = false; R.fading = false; clearStation(); }
      return;
    }
    const st = R.station;
    if (!st || !R.item) return;
    R.t += dt;
    // a drag turns the view a little round the subject; let go and it eases back
    if (inp && inp.down) R.orbitV += (inp.dx || 0) * -0.0007;
    R.orbitV *= Math.exp(-dt * 4);
    R.orbit = clamp(R.orbit + R.orbitV, -0.35, 0.35);
    if (!(inp && inp.down)) R.orbit = damp(R.orbit, 0, 0.8, dt);
    HANDS.begin();
    try {
      st.anim(Math.min(R.t, st.duration + 30), dt, X);
      clampTools(st);
      // parts cut by planes: the planes follow their pivots
      syncClip(R.item);
      if (st.parts) for (const p of st.parts) syncClip(p);
    } catch (e) {
      if (!R.animErr) { R.animErr = true; console.warn('cook: anim', e); }
    }
    if (R.state === 'choose' && !R.readyFired && pass.amount > 0.6) {
      R.readyFired = true;
      if (R.onReady) { try { R.onReady(R.c); } catch (_) { /* caller */ } }
    }
    // the step the cook is on, for the caption under the dish's name
    if (R.state === 'cook' && R.dish) {
      const steps = R.dish.stepsZh, n = steps.length;
      const t0 = 1.2, t1 = Math.max(t0 + 1, st.duration - 3.2);
      const times = st.stepTimes || steps.map((_, i) => t0 + (t1 - t0) * (i / n));
      let i = 0; while (i + 1 < n && R.t >= times[i + 1]) i++;
      if (i !== R.stepI) { R.stepI = i; try { bus.emit('cook-step', { i, n, zh: steps[i], en: R.dish.stepsEn[i], dish: R.dish.id }); } catch (_) { /* no listener */ } }
    }
    if (R.state === 'cook' && R.t >= st.duration) {
      R.state = 'done';
      beginDoneHero();
      syncHud();
      const result = buildCraftResult();
      if (!R.doneFired) {
        R.doneFired = true;
        try { if (sfx.cookPlate) sfx.cookPlate(result && result.stars ? result.stars : 4); else sfx.chime(); } catch (_) { /* no audio */ }
        if (R.onDone) {
          try { R.onDone(R.rigKey, R.c, R.dish && R.dish.id, result); } catch (_) { /* caller */ }
        } else {
          try { bus.emit('cook-done', R.rigKey, R.c, R.dish && R.dish.id, result); } catch (_) { /* no listener */ }
        }
        injectDoneTastingBadge(result);
      }
    }
    if (R.state === 'done') updateDoneHero(dt);
    applyCam(R.t, dt);
    if (!cookHandsEnabled()) {
      arms.show(false);
    } else if (R.debugCam) {
      // a debug view: the arms are posed as the kitchen's own camera would see them
      R.armPass = true; applyCam(R.t, 0); R.armPass = false;
      armCam.copy(camera);
      applyCam(R.t, 0);
      arms.update(armCam, dt);
    } else arms.update(camera, dt);
    steam.update(dt);
    drips.update(dt);
    finishSpark.update(dt);
    if (st.extraFx) for (const fx of st.extraFx) fx.update(dt);
    if (st.tickers) for (const b of st.tickers) b.update(dt);
    updateCraft(dt);
  };

  R.resize = () => { if (R.station) applyCam(R.t, 0); };

  /* ---- dev measurements (the probe uses these; nothing in play calls them) ---- */
  arms.samples = (side) => handSamples(arms.hand(side), 3);
  /* Run the current dish from the start without drawing, measuring every contact each dt
     seconds. Returns the worst of each pair and every moment a pair went past its tolerance. */
  R.clipScan = (dt = 0.1) => {
    const st = R.station;
    if (!st || !R.item) return null;
    const key2 = R.rigKey, dishId = R.dish ? R.dish.id : null;
    build(key2, R.c, dishId);
    const worst = new Map(), over = [];
    const S = R.station;
    /* motion: the largest step each tool and the food takes between two samples, in position
       (m/s) and in turn (deg/s), so a pop between steps shows as a number, not only by eye */
    const movers = [];
    S.group.traverse((o) => { if (o.userData && o.userData.handle) movers.push([o.name || o.userData.handle.kind, o]); });
    movers.push(['food', R.item.pivot]);
    const last = new Map(), jumps = new Map();
    const _wp = V3(), _wq = new THREE.Quaternion();
    for (let t = 0; t <= S.duration + 0.001; t += dt) {
      R.t = t;
      HANDS.begin();
      try { S.anim(t, dt, X); clampTools(S); syncClip(R.item); if (S.parts) for (const p of S.parts) syncClip(p); } catch (e) { return { error: String(e && e.message) }; }
      for (const [nm, o] of movers) {
        if (!o.visible) { last.delete(o); continue; }
        o.updateMatrixWorld(true);
        o.getWorldPosition(_wp); o.getWorldQuaternion(_wq);
        const l = last.get(o);
        if (l && t > dt * 1.5) {
          const v = _wp.distanceTo(l.p) / dt, a = THREE.MathUtils.radToDeg(_wq.angleTo(l.q)) / dt;
          const j = jumps.get(nm) || { v: 0, tv: 0, a: 0, ta: 0 };
          if (v > j.v) { j.v = v; j.tv = +t.toFixed(2); }
          if (a > j.a) { j.a = a; j.ta = +t.toFixed(2); }
          jumps.set(nm, j);
        }
        last.set(o, { p: _wp.clone(), q: _wq.clone() });
      }
      applyCam(t, dt);
      if (cookHandsEnabled()) arms.update(camera, dt);
      else arms.show(false);
      for (const r of clipMeasure(S, R.item, arms)) {
        // a knife is meant to go into the food; against a plate or a pot it is not
        const tol = r.bFood && r.tool ? (r.toolCut || r.tol) : r.tol;
        const k = `${r.a}→${r.b}`;
        const w = worst.get(k);
        if (!w || r.d < w.d) worst.set(k, { d: r.d, t: +t.toFixed(2), tol });
        if (r.d < -tol) over.push({ pair: k, t: +t.toFixed(2), mm: +(r.d * 1000).toFixed(1), p: r.p });
      }
    }
    const pairs = [...worst.entries()].map(([k, w]) => ({ pair: k, mm: +(w.d * 1000).toFixed(1), t: w.t, tolMm: +(w.tol * 1000).toFixed(1) })).sort((a, b) => a.mm - b.mm);
    // group the over-tolerance moments by pair: first, last and deepest
    const byPair = {};
    for (const o of over) { const b = byPair[o.pair] || (byPair[o.pair] = { from: o.t, to: o.t, mm: o.mm, at: o.t, n: 0 }); b.to = o.t; b.n++; if (o.mm <= b.mm) { b.mm = o.mm; b.at = o.t; b.p = o.p; } }
    const motion = Object.fromEntries([...jumps.entries()].map(([k, j]) => [k, { mps: +j.v.toFixed(2), at: j.tv, dps: Math.round(j.a), atA: j.ta }]));
    // every over-tolerance moment, kept for a profile of one pair across the dish (dev only)
    R.clipTrace = over;
    return { dish: dishId, kitchen: key2, duration: S.duration, steps: Math.round(S.duration / dt), pairs: pairs.slice(0, 40), over: byPair, motion };
  };
  /* what the kitchen costs to draw: calls and triangles of one render of the kitchen alone */
  R.stats = () => {
    const r = engine.renderer, info = r.info;
    const auto = info.autoReset;
    info.autoReset = false; info.reset();
    r.setRenderTarget(pass.rtScene); r.render(scene, camera); r.setRenderTarget(null);
    const out = { calls: info.render.calls, triangles: info.render.triangles, ...treeStats(scene), programs: info.programs ? info.programs.length : 0, textures: info.memory.textures, geometries: info.memory.geometries };
    info.autoReset = auto;
    return out;
  };

  R.dispose = () => {
    try { if (typeof offQuality === 'function') offQuality(); } catch (_) {}
    try { if (typeof offCookDone === 'function') offCookDone(); } catch (_) {}
    cookStyle.remove();
    prepping.remove();
    craftHud.remove();
    window.removeEventListener('pointerup', onCraftPointerUp, true);
    window.removeEventListener('pointercancel', onCraftPointerUp, true);
    window.removeEventListener('keydown', onCraftKeyDown, true);
    window.removeEventListener('keyup', onCraftKeyUp, true);
    clearStation();
    arms.dispose();
    scene.remove(drips.points); drips.dispose();
    scene.remove(finishSpark.points); finishSpark.dispose();
    scene.remove(steam.mesh); steam.dispose();
    pass.dispose();
    if (env) env.dispose();
    R.state = 'idle';
  };

  return R;
}
