/* The sounder (探鱼器) on the boat's console.

   A real unit scrolls right to left, one column per ping. What it draws is the strength of
   what comes back at each depth, through a fixed palette (navy → blue → green → yellow →
   orange → red). This one is driven by what is actually down there:

     - single fish are arches (∩: the fish is nearest the transducer when it is under the
       middle of the cone). How thick, how long and how hot an arch is follows the fish's
       real length, so a 30 cm mackerel is a thin green-yellow tick and a 1.5 m tuna is a
       long, thick arch with a red core;
     - bait is a speckled cloud: many tiny returns, mostly weak, denser in the middle of a ball;
     - the bottom is a hard band (red on top, softer below) with a faint second echo at twice
       the depth;
     - the rig is drawn in its own colour: the jig as a bright line (a diagonal while it falls,
       with the flutter in it), a sinker and a live bait as a fine line and a small wavy mark,
       a predator closing on the bait as a thick mark that rises toward it;
     - Fish ID: optional icons over each arch with the size the unit estimates (±10 %).

   createSonar(canvas) → { draw(mode, dt), fishId, reset() }. The method feeds it through
   mode.sonarFeed() (see sea_slimshi.js); older modes that only have layers/bottomM/depthM
   still draw. Adapts typography cleanly when scaled into compact mobile slots so it never
   collides with the PiP camera or right-hand action dock. */

import { clamp, noise1 } from './core_slimshi.js';
import { profile } from './profile_slimshi.js';

const PING_RATE = 8;              // calm slow-scroll columns per second (anti-vertigo)

/* the palette, as a lookup table: index = return strength 0..255 */
const LUT = (() => {
  const stops = [
    [0.00, [6, 14, 34]], [0.10, [10, 26, 62]], [0.24, [16, 60, 128]], [0.36, [22, 128, 178]],
    [0.48, [40, 196, 170]], [0.60, [130, 226, 86]], [0.70, [236, 232, 60]], [0.80, [250, 168, 40]],
    [0.90, [240, 70, 30]], [1.00, [168, 18, 34]]
  ];
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    let k = 0; while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
    const [a, ca] = stops[k], [b, cb] = stops[k + 1];
    const u = clamp((v - a) / (b - a));
    for (let j = 0; j < 3; j++) out[i * 3 + j] = ca[j] + (cb[j] - ca[j]) * u;
  }
  return out;
})();
const shade = (v) => { const i = (clamp(v) * 255) | 0; return `rgb(${LUT[i * 3]},${LUT[i * 3 + 1]},${LUT[i * 3 + 2]})`; };

/* how a fish shows: an arch is as long as the fish is (the time its length spends in the
   cone); how thick and how hot it is follows its bulk — the swim bladder and body that throw
   the sound back — so a metre of thin hairtail is a long orange line and a metre of tuna is a
   fat red arch. kg (optional) gives that bulk as an equivalent length: 10 kg ~ 100 cm. */
export function echoOf(L, pxPerM, kg = null) {
  const B = kg != null && kg > 0 ? 100 * Math.cbrt(kg / 10) : L;
  return {
    thick: clamp(1.4 + B * 0.065 + pxPerM * B * 0.002, 1.6, 17),
    len: Math.round(clamp(8 + L * 0.16, 8, 52)),
    amp: clamp(1.5 + L * 0.035, 1.5, 9),
    peak: clamp(0.62 + clamp(B / 100) * 0.38, 0.62, 1.0)
  };
}

export function createSonar(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = Math.max(1, Math.round(canvas.clientWidth || canvas.width || 1));
  const cssH = Math.max(1, Math.round(canvas.clientHeight || canvas.height || 1));
  const W = cssW;
  const H = cssH;
  const compactInit = W < 155;
  const AS = (!compactInit && W >= 176) ? 18 : 0;
  const AX = 30, TW = Math.max(24, W - AX - AS);
  if (!canvas.style.width) canvas.style.width = `${cssW}px`;
  if (!canvas.style.height) canvas.style.height = `${cssH}px`;
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const trace = document.createElement('canvas'); trace.width = TW; trace.height = H;
  const tc = trace.getContext('2d');
  tc.imageSmoothingEnabled = false;
  tc.fillStyle = 'rgb(6,14,34)'; tc.fillRect(0, 0, TW, H);
  const colImg = tc.createImageData(1, H);
  const v = new Float32Array(H);
  const ascope = new Float32Array(H);
  const over = new Float32Array(H * 3);
  const overA = new Float32Array(H);
  let acc = 0, ping = 0, maxD = 0, lastFeedKey = '';
  const arches = [];
  const icons = [];
  const S = { fishId: true, draw, reset };
  const SERIF = '"Fida Formal Serif", "Noto Serif SC", Georgia, serif';
  const MONO = '"SFMono-Regular", "Roboto Mono", "Fida Mono", ui-monospace, Menlo, monospace';

  function reset() {
    tc.fillStyle = 'rgb(6,14,34)'; tc.fillRect(0, 0, TW, H);
    arches.length = 0; icons.length = 0;
  }

  /* the feed: what the method can tell the sounder this frame */
  function feedOf(m) {
    if (m.sonarFeed) return m.sonarFeed();
    return { bottom: m.bottomM || 100, lure: m.depthM > 0.3 ? { d: m.depthM, kind: 'jig' } : null, layers: (m.layers || []).map((l) => ({ ...l, bait: 0.6, fish: [] })), targets: [], flag: null };
  }

  function paint(c, y, r, g, b, a) {
    const yi = y | 0;
    if (yi < 0 || yi >= H) return;
    over[yi * 3] = r; over[yi * 3 + 1] = g; over[yi * 3 + 2] = b; overA[yi] = Math.max(overA[yi], a);
  }

  function column(F) {
    const pxM = H / maxD;
    v.fill(0); overA.fill(0);
    const bottom = F.bottom;
    for (let y = 0; y < H; y++) {
      const d = y / pxM;
      let e = 0.03 + Math.random() * 0.05 * Math.max(0.2, 1 - d / maxD);
      if (d < 2.4) e = Math.max(e, (Math.random() < 0.55 ? 0.3 + Math.random() * 0.35 : 0.12) * (1 - d / 2.4));
      const tcl = Math.exp(-Math.pow((d - (F.thermo || 24)) / 1.6, 2));
      if (tcl > 0.2 && Math.random() < tcl * 0.18) e = Math.max(e, 0.2 + Math.random() * 0.12);
      if (Math.random() < 0.0035) e = Math.max(e, 0.32 + Math.random() * 0.2);
      v[y] = e;
    }
    for (const l of F.layers) {
      if (!l.bait) continue;
      const seed = l.seed || 0;
      const presence = noise1(ping * 0.021 + seed * 13.1) * 0.5 + 0.5;
      const on = clamp((presence - (0.62 - l.bait * 0.35)) / 0.18);
      if (on <= 0) continue;
      const cen = l.depth + noise1(ping * 0.013 + seed * 7.7) * l.spread * 0.35;
      const half = l.spread * (0.35 + 0.65 * on) * (0.7 + 0.3 * noise1(ping * 0.05 + seed));
      const y0 = Math.max(0, ((cen - half) * pxM) | 0), y1 = Math.min(H - 1, ((cen + half) * pxM) | 0);
      for (let y = y0; y <= y1; y++) {
        const u = (y / pxM - cen) / Math.max(0.3, half);
        const k = Math.max(0, 1 - u * u) * on;
        if (Math.random() < k * (0.22 + l.bait * 0.35)) v[y] = Math.max(v[y], 0.3 + k * (0.28 + l.bait * 0.22) * Math.random() + (Math.random() < k * l.bait * 0.2 ? 0.18 : 0));
      }
    }
    for (const l of F.layers) {
      if (!l.fish || !l.fish.length) continue;
      for (const f of l.fish) {
        if (Math.random() > (f.inCone || 0.011)) continue;
        if (arches.filter((a) => a.layer === l).length > 5) break;
        const e = echoOf(f.lengthCm || 30, pxM, f.weightKg);
        const d = clamp(l.depth + (Math.random() - 0.5) * l.spread * 1.3, 2, bottom - 0.6 - (f.lengthCm || 30) / 200);
        arches.push({ age: 0, len: e.len, yc: d * pxM, e, L: f.lengthCm || 30, kg: f.weightKg, est: (f.lengthCm || 30) * (0.9 + Math.random() * 0.2), layer: l });
      }
    }
    for (let i = arches.length - 1; i >= 0; i--) {
      const a = arches[i];
      const u = a.age / a.len;
      const yc = a.yc + (1 - Math.sin(Math.PI * u)) * a.e.amp * 1.6;
      const edge = Math.pow(Math.sin(Math.PI * u), 0.5);
      echo(yc, a.e.thick * (0.55 + 0.45 * edge), a.e.peak * (0.75 + 0.25 * edge));
      if (S.fishId && a.age === (a.len >> 1) && a.L >= 12) addIcon(yc - a.e.thick * 0.5 - 3, a.L, a.est, a.kg);
      a.age++;
      if (a.age > a.len) arches.splice(i, 1);
    }
    {
      const hard = F.hard != null ? F.hard : 0.7;
      const yb = bottom * pxM;
      const band = 3 + hard * 4;
      for (let y = Math.max(0, yb | 0); y < H; y++) {
        const dy = y - yb;
        let e = dy < band ? 1.0 - dy / band * 0.12 : Math.max(0.24, 0.86 - (dy - band) / (H * 0.12) * 0.5) * (0.85 + Math.random() * 0.15);
        if (dy > band + H * 0.1) e = Math.max(0.16, e - 0.2) * (0.7 + Math.random() * 0.3);
        v[y] = Math.max(v[y], e);
      }
      const y2 = bottom * 2 * pxM;
      if (y2 < H - 2) for (let y = y2 | 0; y < Math.min(H, (y2 + 3 + hard * 2) | 0); y++) v[y] = Math.max(v[y], 0.36 + hard * 0.12);
    }
    for (const t of F.targets || []) {
      const y = t.d * pxM;
      if (t.kind === 'bait') echo(y + Math.sin(ping * 0.5) * 1.2, echoOf(t.L, pxM, t.kg).thick * 0.8, 0.66);
      else if (t.kind === 'fish') { const e = echoOf(t.L, pxM, t.kg); echo(y, e.thick, e.peak * (t.s || 1)); }
      else if (t.kind === 'school') echo(y + (Math.random() - 0.5) * 3, 2.2, 0.55 + Math.random() * 0.15);
    }
    const lure = F.lure;
    if (lure && lure.d > 0.25) {
      const y = lure.d * pxM;
      if (lure.kind === 'jig') {
        const smear = clamp((lure.v || 0) * pxM / PING_RATE, 0, 20);
        for (let k = -1; k <= 1 + smear; k++) paint(null, y - k, 255, 214, 92, k <= 1 ? 1 : 0.55);
      } else if (lure.kind === 'sinker') {
        paint(null, y, 255, 214, 92, 1); paint(null, y + 1, 255, 214, 92, 0.8);
      }
    }
    const data = colImg.data;
    for (let y = 0; y < H; y++) {
      ascope[y] = Math.max(v[y], ascope[y] * 0.82);
      const i = (clamp(v[y]) * 255) | 0;
      let r = LUT[i * 3], g = LUT[i * 3 + 1], b = LUT[i * 3 + 2];
      const a = overA[y];
      if (a > 0) { r += (over[y * 3] - r) * a; g += (over[y * 3 + 1] - g) * a; b += (over[y * 3 + 2] - b) * a; }
      data[y * 4] = r; data[y * 4 + 1] = g; data[y * 4 + 2] = b; data[y * 4 + 3] = 255;
    }
    tc.globalCompositeOperation = 'copy';
    tc.drawImage(trace, -1, 0);
    tc.globalCompositeOperation = 'source-over';
    tc.putImageData(colImg, TW - 1, 0);
    for (let i = icons.length - 1; i >= 0; i--) { icons[i].age++; if (icons[i].age > TW + 30) icons.splice(i, 1); }
    ping++;
  }

  function echo(yc, thick, peak) {
    const h = thick * 0.5;
    const y0 = Math.max(0, Math.floor(yc - h - 1)), y1 = Math.min(H - 1, Math.ceil(yc + h + 1));
    for (let y = y0; y <= y1; y++) {
      const k = 1 - Math.abs(y - yc) / (h + 1);
      if (k <= 0) continue;
      v[y] = Math.max(v[y], peak * (0.42 + 0.58 * Math.pow(k, 0.7)));
    }
  }

  function addIcon(y, L, est, kg) {
    for (const ic of icons) if (ic.age < 26 && Math.abs(ic.y - y) < 14) return;
    icons.push({ age: 0, y, L, est, B: kg != null ? 100 * Math.cbrt(kg / 10) : L });
  }

  function glyph(x, y, L) {
    const s = L < 40 ? 0.7 : L < 90 ? 1 : 1.4;
    const col = L < 40 ? '#bff0a8' : L < 90 ? '#ffe070' : '#ff7a52';
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = 1.2 / s;
    ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2); ctx.moveTo(4.2, 0); ctx.lineTo(8, -2.6); ctx.lineTo(8, 2.6); ctx.closePath();
    ctx.stroke(); ctx.fill();
    ctx.fillStyle = '#10202a'; ctx.beginPath(); ctx.arc(-2.6, -0.5, 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(m, dt) {
    const F = feedOf(m);
    const bottom = Math.max(8, F.bottom || 100);
    const want = Math.ceil(bottom * 1.12 / 10) * 10;
    const key = F.groundId || '';
    if (want !== maxD || (key && lastFeedKey && key !== lastFeedKey)) {
      if (maxD) reset();
      maxD = want;
    }
    if (key !== lastFeedKey) lastFeedKey = key;
    acc += dt * PING_RATE;
    let n = 0;
    while (acc >= 1 && n++ < 8) { acc -= 1; column(F); }
    if (acc > 8) acc = 0;
    const zh = profile.settings.lang !== 'en';
    const compact = (canvas.clientWidth || W) < 155;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(trace, AX, 0);
    
    if (AS > 0) {
      const asX = AX + TW;
      ctx.fillStyle = '#050c12';
      ctx.fillRect(asX, 0, AS, H);
      ctx.fillStyle = 'rgba(143,216,200,.35)';
      ctx.fillRect(asX, 0, 1, H);
      for (let y = 0; y < H; y++) {
        const val = ascope[y];
        if (val > 0.05) {
          ctx.fillStyle = shade(val);
          ctx.fillRect(asX + 1, y, Math.min(AS - 2, val * (AS - 2)), 1);
        }
      }
      ctx.fillStyle = 'rgba(143,216,200,.8)';
      ctx.font = `700 12px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('A', asX + AS * 0.5, 10);
    }
    
    const thermo = F.thermo || 24;
    if (thermo > 4 && thermo < maxD - 4) {
      const ty = Math.round((thermo / maxD) * H);
      ctx.strokeStyle = 'rgba(143,216,200,.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(AX, ty);
      ctx.lineTo(W, ty);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // depth grid and ruler
    ctx.fillStyle = '#071119'; ctx.fillRect(0, 0, AX, H);
    ctx.font = compact ? `700 12px ${MONO}` : `600 12px ${MONO}`;
    ctx.textAlign = 'right';
    const step = maxD > 60 ? 20 : maxD > 24 ? 10 : 5;
    for (let d = step; d < maxD; d += step) {
      const y = Math.round((d / maxD) * H);
      ctx.fillStyle = 'rgba(143,216,200,.14)'; ctx.fillRect(AX, y, TW, 1);
      ctx.fillStyle = 'rgba(143,216,200,.82)'; ctx.fillText(String(d), AX - 4, y + 3);
    }
    ctx.fillStyle = 'rgba(143,216,200,.35)'; ctx.fillRect(AX - 1, 0, 1, H);
    for (let y = 0; y < 60; y++) { ctx.fillStyle = shade(y / 59); ctx.fillRect(W - 4, 26 + y, 3, 1); }

    if (S.fishId) {
      ctx.textAlign = 'center';
      ctx.font = compact ? `700 12px ${MONO}` : `600 12px ${MONO}`;
      for (const ic of icons) {
        const x = AX + TW - 1 - ic.age;
        if (x < AX + 6) continue;
        glyph(x, ic.y - 4, ic.B);
        const est = Math.max(5, Math.round(ic.est / 5) * 5);
        const label = est >= 100 ? `${(est / 100).toFixed(1)}m` : `${est}`;
        ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillText(label, x + 1, ic.y - 10 + 1);
        ctx.fillStyle = ic.B >= 90 ? '#ffb08a' : '#e8f4ee'; ctx.fillText(label, x, ic.y - 10);
      }
    }
    // Visual Target Fish-Zone Bracket & Self-Explanatory Drop/Strike Cue right on the Sonar!
    const activeLayers = (F.layers || []).filter((l) => l && l.fish && l.fish.length);
    const bestLayer = activeLayers.sort((a, b) => (b.big || 0) + b.fish.length * 0.1 - ((a.big || 0) + a.fish.length * 0.1))[0] || null;
    if (bestLayer && F.rigKind !== 'topwater' && F.modeState !== 'fight' && F.modeState !== 'landing') {
      const topD = Math.max(2, bestLayer.depth - bestLayer.spread * 0.9);
      const botD = Math.min(bottom - 1, bestLayer.depth + bestLayer.spread * 0.9);
      const y0 = Math.round((topD / maxD) * H), y1 = Math.round((botD / maxD) * H);
      const ldNow = F.lure ? F.lure.d : -99;
      const inZone = ldNow >= topD - 1.5 && ldNow <= botD + 1.5;
      ctx.save();
      ctx.fillStyle = inZone ? 'rgba(96,232,168,.13)' : 'rgba(255,212,92,.08)';
      ctx.fillRect(AX, y0, TW, Math.max(8, y1 - y0));
      ctx.strokeStyle = inZone ? 'rgba(116,245,180,.92)' : 'rgba(255,212,92,.58)';
      ctx.lineWidth = inZone ? 2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(AX + 6, y0); ctx.lineTo(AX + 1, y0); ctx.lineTo(AX + 1, y1); ctx.lineTo(AX + 6, y1);
      ctx.stroke();
      if (F.modeState === 'drop' && inZone && !compact) {
        const msg = zh ? '● 到鱼层 · 点左键' : '● In Zone · Click!';
        ctx.font = `700 12px ${SERIF}`;
        const bw = ctx.measureText(msg).width + 12;
        const by = clamp((y0 + y1) * 0.5 - 9, 20, H - 68);
        ctx.fillStyle = 'rgba(10,36,28,.92)';
        ctx.fillRect(W - bw - 6, by, bw, 18);
        ctx.strokeStyle = 'rgba(116,245,180,.9)';
        ctx.strokeRect(W - bw - 6, by, bw, 18);
        ctx.fillStyle = '#baffdc';
        ctx.textAlign = 'right';
        ctx.fillText(msg, W - 12, by + 13);
      }
      ctx.restore();
    }

    // Visual Circle-Hook Strike Bar on Live-Bait Run ('take' state)
    if (F.takeProg != null) {
      const p = clamp(F.takeProg, 0, 1);
      const ready = p >= 0.65;
      const bx = AX + 6, by = 22, bw = TW - 12, bh = 18;
      ctx.save();
      ctx.fillStyle = 'rgba(6,16,22,.92)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = ready ? 'rgba(92,228,156,.85)' : 'rgba(245,186,72,.75)';
      ctx.fillRect(bx + 2, by + 2, (bw - 4) * p, bh - 4);
      ctx.strokeStyle = ready ? '#9ef5c8' : '#ffd478';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#fff';
      ctx.font = `700 12px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.fillText(ready ? (zh ? '✓ 按空格刺鱼！' : '✓ Press Space!') : (zh ? '吞饵中…等绿满' : 'Swallowing…'), bx + bw * 0.5, by + 13);
      ctx.restore();
    }

    if (F.alert) {
      const y = (F.alert.d / maxD) * H;
      ctx.strokeStyle = 'rgba(255,120,90,.72)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(W - 44, y - 9, 36, 18);
      ctx.fillStyle = 'rgba(255,180,140,.9)'; ctx.font = `700 12px ${MONO}`; ctx.textAlign = 'right';
      ctx.fillText('!', W - 47, y + 4);
    }
    if (!compact) {
      ctx.textAlign = 'left'; ctx.font = `700 12px ${SERIF}`;
      ctx.fillStyle = 'rgba(5,14,20,.75)'; ctx.fillRect(AX + 2, 3, 96, 13);
      ctx.fillStyle = 'rgba(143,216,200,.9)'; ctx.fillText(`200kHz${S.fishId ? ' · FISH ID' : ''}`, AX + 6, 13);
    }
    if (F.flag && F.flag.text) {
      const y = F.flag.d != null ? clamp((F.flag.d / maxD) * H - 16, 20, H - 60) : 40;
      const a = clamp(F.flag.k == null ? 1 : F.flag.k);
      ctx.font = `700 12px ${SERIF}`;
      const w = ctx.measureText(F.flag.text).width + 12;
      ctx.fillStyle = `rgba(5,14,20,${0.82 * a})`; ctx.fillRect(W - w - 8, y, w, 16);
      ctx.fillStyle = F.flag.color || `rgba(255,214,92,${a})`; ctx.textAlign = 'right'; ctx.fillText(F.flag.text, W - 14, y + 12);
    }
    // readouts: the rig's depth, the bottom, and the rig itself
    ctx.fillStyle = 'rgba(5,14,20,.86)'; ctx.fillRect(W - 96, H - 46, 92, 42);
    ctx.textAlign = 'right';
    const ld = F.lure ? F.lure.d : 0;
    ctx.fillStyle = '#ffd24a'; ctx.font = compact ? `700 16px ${MONO}` : `700 15px ${MONO}`;
    ctx.fillText(F.lure && F.lure.kind === 'pop' ? (zh ? '水面' : 'TOP') : `${ld.toFixed(1)} m`, W - 8, H - 25);
    ctx.fillStyle = 'rgba(190,225,218,.9)'; ctx.font = compact ? `600 12px ${SERIF}` : `600 12px ${SERIF}`;
    ctx.fillText(`${zh ? '水深' : 'depth'} ${bottom.toFixed(0)} m`, W - 8, H - 9);
    if (F.rigLabel && !compact) {
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(5,14,20,.82)';
      ctx.font = `700 12px ${SERIF}`;
      const w = ctx.measureText(F.rigLabel).width + 10;
      ctx.fillRect(AX + 3, H - 20, w, 16);
      ctx.fillStyle = '#cfe8de'; ctx.fillText(F.rigLabel, AX + 8, H - 8);
    }
  }
  return S;
}
