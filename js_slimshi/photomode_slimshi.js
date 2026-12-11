/* AAA 3D Souvenir Photo Mode Studio (📸 纪念摄影棚)
   Works across #aquarium (Giant Tank & Courtyard Pond), #card (3D Catch Weigh Slip), and Swim HUD (#rail).
   4 Artisanal Frames · 3 Live Filter Tones · Song-Ink × Champagne Bottom Dock · 渔乐珍藏 Vermilion Seal PNG Export. */

import * as THREE from 'three';
import { clamp, damp } from './core_slimshi.js';
import { SPECIES, SPOTS, SPECIALS, RANKS } from './content_slimshi.js';
import { profile } from './profile_slimshi.js';
import { sfx } from './audio_slimshi.js';

const PM_STYLE_ID = 'fida-photomode-slimshi-style';
const PM_FRAMES = [
  { id: 'raw', zh: '✨ 原片直出', en: '✨ Original' },
  { id: 'xuan', zh: '📜 宋锦宣纸鱼拓框', en: '📜 Xuan Scroll' },
  { id: 'cinema', zh: '🎬 电影宽银幕 2.35:1', en: '🎬 Cinema 2.35:1' },
  { id: 'king', zh: '👑 鎏金鱼王荣光框', en: '👑 Trophy Gold' }
];
const PM_FILTERS = [
  { id: 'natural', zh: '自然原色', en: 'Natural', css: 'none', wash: null, lift: null, vig: 0.08 },
  { id: 'celadon', zh: '江南烟青', en: 'Jiangnan Mist', css: 'saturate(0.86) contrast(1.06) brightness(1.02) hue-rotate(-7deg)', wash: 'rgba(72,138,136,0.13)', lift: 'rgba(214,240,236,0.06)', vig: 0.22 },
  { id: 'gilded', zh: '落日鎏金', en: 'Golden Dusk', css: 'saturate(1.18) contrast(1.07) sepia(0.18) brightness(1.03)', wash: 'rgba(236,156,52,0.15)', lift: 'rgba(255,228,170,0.07)', vig: 0.24 }
];

let activeSession = null;
const pmEsc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function pmEnsureStyles() {
  if (typeof document === 'undefined' || document.getElementById(PM_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = PM_STYLE_ID;
  st.textContent = [
    'body.fida-pm-active #hud, body.fida-pm-active #aquarium .aq-panel, body.fida-pm-active #aquarium .aq-zen-pill, body.fida-pm-active #devstats, body.fida-pm-active #devchip, body.fida-pm-active #devpanel { opacity:0!important; visibility:hidden!important; pointer-events:none!important; }',
    'body.fida-pm-active #toasts { z-index:72!important; }',
    '#fida-pm-root { position:fixed; inset:0; z-index:62; pointer-events:none; font-family:var(--serif,"Noto Serif SC",serif); user-select:none; -webkit-user-select:none; }',
    '.fida-pm-tint,.fida-pm-frame,.fida-pm-flash { position:absolute; inset:0; pointer-events:none; }',
    '.fida-pm-flash { background:#fffdf8; opacity:0; transition:opacity .36s ease-out; z-index:6; } .fida-pm-flash.fire { opacity:.82; transition:none; }',
    '.fida-pm-top { position:absolute; top:max(12px,env(safe-area-inset-top,0px)); left:50%; transform:translateX(-50%); z-index:5; padding:5px 14px; border-radius:999px; background:rgba(16,20,24,.64); border:1px solid rgba(226,194,128,.32); color:rgba(248,242,228,.92); font-size:12px; letter-spacing:.03em; white-space:nowrap; backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px); }',
    '.fida-pm-seal-tag { display:inline-grid; grid-template-columns:1fr 1fr; place-items:center; width:36px; height:36px; padding:2px; background:linear-gradient(135deg,#be3124,#961f15); border:1.5px solid rgba(252,242,226,.88); border-radius:4px; color:#fcf4e6; font-size:12px; font-weight:700; line-height:1; box-shadow:0 2px 8px rgba(0,0,0,.28); flex:none; }',
    '.fida-pm-frame.f-raw .pm-corner { position:absolute; width:22px; height:22px; border-color:rgba(255,244,218,.55); border-style:solid; }',
    '.fida-pm-frame.f-raw .c-tl { top:20px; left:20px; border-width:1.5px 0 0 1.5px; } .fida-pm-frame.f-raw .c-tr { top:20px; right:20px; border-width:1.5px 1.5px 0 0; }',
    '.fida-pm-frame.f-raw .c-bl { bottom:112px; left:20px; border-width:0 0 1.5px 1.5px; } .fida-pm-frame.f-raw .c-br { bottom:112px; right:20px; border-width:0 1.5px 1.5px 0; }',
    '.fida-pm-frame.f-xuan { border:clamp(10px,2vw,22px) solid #f6efe0; box-shadow:inset 0 0 0 2px #bfa67a, inset 0 0 0 6px rgba(246,239,224,.85); }',
    '.fida-pm-frame.f-xuan .pm-xuan-bar { position:absolute; left:0; right:0; bottom:0; padding:8px 18px 104px; background:linear-gradient(180deg,rgba(246,239,224,0) 0%,rgba(246,239,224,.94) 34%,#f6efe0 100%); display:flex; align-items:center; justify-content:space-between; gap:12px; color:#221c14; }',
    '.fida-pm-frame.f-cinema .pm-bar-top,.fida-pm-frame.f-cinema .pm-bar-bot { position:absolute; left:0; right:0; height:clamp(38px,10vh,88px); background:#0a0c0f; }',
    '.fida-pm-frame.f-cinema .pm-bar-top { top:0; border-bottom:1px solid rgba(218,184,112,.42); } .fida-pm-frame.f-cinema .pm-bar-bot { bottom:0; height:clamp(86px,15vh,132px); border-top:1px solid rgba(218,184,112,.42); display:flex; align-items:flex-start; justify-content:space-between; padding:8px 22px 0; color:rgba(244,236,218,.9); }',
    '.fida-pm-frame.f-king { inset:10px; border:2px solid rgba(232,194,112,.88); box-shadow:inset 0 0 0 4px rgba(18,14,10,.48), inset 0 0 0 5.5px rgba(245,216,142,.62); }',
    '.fida-pm-frame.f-king .pm-king-crest { position:absolute; top:8px; left:50%; transform:translateX(-50%); padding:3px 14px; border-radius:999px; background:linear-gradient(90deg,#241a0c,#3b2a12,#241a0c); border:1px solid #e5be6b; color:#fce5a8; font-size:11.5px; font-weight:700; letter-spacing:.1em; white-space:nowrap; }',
    '.fida-pm-dock { position:absolute; left:50%; bottom:max(12px,env(safe-area-inset-bottom,0px)); transform:translateX(-50%); z-index:8; pointer-events:auto; width:min(760px,calc(100vw - 16px)); padding:9px 12px; border-radius:20px; background:rgba(18,22,26,.82); border:1px solid rgba(224,190,120,.38); box-shadow:0 18px 44px rgba(0,0,0,.46); backdrop-filter:blur(20px) saturate(150%); -webkit-backdrop-filter:blur(20px) saturate(150%); display:flex; flex-direction:column; gap:7px; }',
    '.fida-pm-row { display:flex; align-items:center; gap:6px; overflow-x:auto; scrollbar-width:none; -webkit-overflow-scrolling:touch; } .fida-pm-row::-webkit-scrollbar { display:none; }',
    '.fida-pm-pill { flex:0 0 auto; border:1px solid rgba(236,220,188,.22); background:rgba(255,255,255,.06); color:rgba(246,240,228,.88); border-radius:999px; padding:5px 11px; min-height:34px; font:600 12.5px/1.1 var(--serif,serif); cursor:pointer; transition:all .16s ease; white-space:nowrap; }',
    '.fida-pm-pill:hover { background:rgba(255,255,255,.14); } .fida-pm-pill.on { background:linear-gradient(135deg,#e5c378,#c49644); border-color:#f8e2a6; color:#1d1406; box-shadow:0 3px 12px rgba(212,166,76,.35); }',
    '.fida-pm-spacer { flex:1 1 auto; min-width:4px; } .fida-pm-shot { flex:0 0 auto; border:1px solid #f7dfa2; background:linear-gradient(135deg,#c63b2c,#9e2419); color:#fff8ec; border-radius:999px; padding:7px 16px; min-height:38px; font:700 13.5px/1.1 var(--serif,serif); cursor:pointer; box-shadow:0 6px 18px rgba(182,46,34,.45); white-space:nowrap; transition:transform .15s ease; }',
    '.fida-pm-shot:hover { transform:translateY(-1px) scale(1.02); } .fida-pm-exit { flex:0 0 auto; border:1px solid rgba(240,232,216,.28); background:rgba(255,255,255,.10); color:#f5efe2; border-radius:999px; padding:7px 13px; min-height:38px; font:600 12.5px/1.1 var(--serif,serif); cursor:pointer; white-space:nowrap; } .fida-pm-exit:hover { background:rgba(255,255,255,.20); }',
    '@media (pointer:coarse) { .fida-pm-pill,.fida-pm-shot,.fida-pm-exit { min-height:40px; } }'
  ].join('\n');
  document.head.appendChild(st);
}

function pmResolveMeta(game, context, zh) {
  const pick = (o) => (!o ? '' : (zh ? o.zh : o.en));
  const d = new Date();
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  const cItem = (context && context.catchItem) || (game && game.state === 'reveal' ? game.catch : null);
  if (cItem) {
    const sp = cItem.kind === 'fish' ? SPECIES[cItem.id] : (cItem.kind === 'shiba' ? SPECIALS.shiba : null);
    const title = sp ? pick(sp) : (zh ? '珍稀渔获' : 'Prized Catch');
    const wTxt = Number(cItem.weightKg) >= 100 ? Number(cItem.weightKg).toFixed(1) : Number(cItem.weightKg || 0).toFixed(2);
    const lenPart = cItem.lengthCm ? ` · ${Number(cItem.lengthCm).toFixed(1)} cm` : '';
    const qPart = cItem.q != null ? ` · Fida ${Math.round(cItem.q)}` : '';
    const spotObj = (game && game.spotDef) || SPOTS.find((s) => s.id === profile.lastSpot);
    const wherePart = spotObj ? `${pick(spotObj)} · ` : '';
    const isKing = cItem.kind === 'fish' && ((Number(cItem.q) || 0) >= 88 || (Number(cItem.rarity) || (sp && sp.rarity) || 0) >= 3);
    return { title, sub: `${wherePart}${wTxt} kg${lenPart}${qPart} · ${date}`, date, isKing, slug: cItem.id || 'catch' };
  }
  if (game && game.view === 'aquarium' && game.aq) {
    const aq = game.aq;
    const inTank = aq.sceneMode === 'tank';
    const focusFish = (aq.focused && aq.focused.c) || (aq.champion && aq.champion.c) || null;
    const roomTitle = inTank ? (zh ? '室内生态巨缸' : 'Indoor Ecological Tank') : (zh ? '私家曲水鱼塘' : 'Private Courtyard Pond');
    if (focusFish && SPECIES[focusFish.id]) {
      const sp = SPECIES[focusFish.id];
      const wTxt = Number(focusFish.weightKg || 0).toFixed(2);
      const prefix = aq.focused ? '' : (zh ? '镇馆鱼王 · ' : 'Crown Trophy · ');
      return { title: `${roomTitle} · ${pick(sp)}`, sub: `${prefix}${wTxt} kg · Fida ${focusFish.q ?? '-'} · ${date}`, date, isKing: !!aq.champion, slug: inTank ? 'tank' : 'pond' };
    }
    const rk = pick(RANKS[profile.rank || 0] || RANKS[0]);
    return { title: roomTitle, sub: `${rk} · ${date}`, date, isKing: false, slug: inTank ? 'tank' : 'pond' };
  }
  const spotDef = (game && game.spotDef) || SPOTS.find((s) => s.id === profile.lastSpot) || SPOTS[0];
  const rk = pick(RANKS[profile.rank || 0] || RANKS[0]);
  return { title: pick(spotDef) || (zh ? '山水钓场' : 'Waterside Swim'), sub: `${rk} · ${date}`, date, isKing: false, slug: (spotDef && spotDef.id) || 'swim' };
}

/* Hand-carved Cinnabar Vermilion Seal「渔乐珍藏」(traditional right-to-left 2×2 seal script) */
function pmDrawVermilionSeal(ctx, x, y, size) {
  ctx.save();
  const r = Math.max(3, size * 0.07);
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, 'rgba(192,46,33,0.95)');
  grad.addColorStop(1, 'rgba(148,28,19,0.96)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + size - r, y); ctx.quadraticCurveTo(x + size, y, x + size, y + r);
  ctx.lineTo(x + size, y + size - r); ctx.quadraticCurveTo(x + size, y + size, x + size - r, y + size);
  ctx.lineTo(x + r, y + size); ctx.quadraticCurveTo(x, y + size, x, y + size - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); ctx.fill();

  const m = size * 0.09;
  ctx.strokeStyle = 'rgba(252,243,228,0.92)';
  ctx.lineWidth = Math.max(1.5, size * 0.035);
  ctx.strokeRect(x + m, y + m, size - m * 2, size - m * 2);
  ctx.lineWidth = Math.max(1, size * 0.018);
  ctx.beginPath(); ctx.moveTo(x + size * 0.5, y + size * 0.16); ctx.lineTo(x + size * 0.5, y + size * 0.84); ctx.stroke();

  ctx.fillStyle = 'rgba(253,246,234,0.96)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size * 0.31)}px "Ma Shan Zheng","Noto Serif SC","Songti SC","STKaiti",serif`;
  ctx.fillText('渔', x + size * 0.70, y + size * 0.33);
  ctx.fillText('乐', x + size * 0.70, y + size * 0.70);
  ctx.fillText('珍', x + size * 0.30, y + size * 0.33);
  ctx.fillText('藏', x + size * 0.30, y + size * 0.70);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = 'rgba(248,239,222,0.22)';
    ctx.fillRect(x + (((i * 37 + 11) % 97) / 97) * size, y + (((i * 53 + 23) % 89) / 89) * size, Math.max(1, size * 0.024), Math.max(1, size * 0.018));
  }
  ctx.restore();
}

function pmDrawFilteredScene(ctx, src, dx, dy, dw, dh, flt) {
  ctx.save();
  if (flt && flt.css && flt.css !== 'none') {
    try { ctx.filter = flt.css; } catch (_) { /* ignore */ }
  }
  ctx.drawImage(src, dx, dy, dw, dh);
  ctx.filter = 'none';
  if (flt && flt.wash) { ctx.fillStyle = flt.wash; ctx.fillRect(dx, dy, dw, dh); }
  if (flt && flt.lift) {
    const lg = ctx.createLinearGradient(dx, dy, dx, dy + dh);
    lg.addColorStop(0, flt.lift); lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg; ctx.fillRect(dx, dy, dw, dh);
  }
  const cx = dx + dw * 0.5, cy = dy + dh * 0.5, rad = Math.hypot(dw, dh) * 0.54;
  const vg = ctx.createRadialGradient(cx, cy, rad * 0.42, cx, cy, rad);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(8,10,12,${(flt && flt.vig) || 0.08})`);
  ctx.fillStyle = vg; ctx.fillRect(dx, dy, dw, dh);
  ctx.restore();
}

function pmCompositePoster(srcCanvas, filterId, meta, zh) {
  const out = document.createElement('canvas');
  out.width = 1080;
  out.height = 1620;
  const g = out.getContext('2d');
  
  // Xuan-paper background
  g.fillStyle = '#f6efe0';
  g.fillRect(0, 0, 1080, 1620);
  g.fillStyle = 'rgba(132,104,62,0.05)';
  for (let i = 0; i < 400; i++) g.fillRect((((i * 73) % 997) / 997) * 1080, (((i * 131) % 991) / 991) * 1620, 4, 2);
  
  // Header
  g.fillStyle = '#221c14';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 48px "Ma Shan Zheng", "Noto Serif SC", serif';
  g.fillText(zh ? 'Fida 钓场 · 渔获珍藏录' : 'Fida Angling · Trophy Record', 540, 120);
  
  // Seal
  pmDrawVermilionSeal(g, 880, 70, 100);
  
  // Center-cropped 3D WebGL viewport capture
  const sw = srcCanvas.width || 1280;
  const sh = srcCanvas.height || 720;
  const targetW = 960;
  const targetH = 960;
  const scale = Math.max(targetW / sw, targetH / sh);
  const cw = targetW / scale;
  const ch = targetH / scale;
  const cx = (sw - cw) / 2;
  const cy = (sh - ch) / 2;
  
  const flt = PM_FILTERS.find((f) => f.id === filterId) || PM_FILTERS[0];
  
  g.save();
  g.translate(60, 240);
  
  // Gold hairline border
  g.strokeStyle = '#bfa67a';
  g.lineWidth = 4;
  g.strokeRect(-4, -4, targetW + 8, targetH + 8);
  g.strokeStyle = 'rgba(72,54,28,0.35)';
  g.lineWidth = 2;
  g.strokeRect(-12, -12, targetW + 24, targetH + 24);
  
  g.beginPath();
  g.rect(0, 0, targetW, targetH);
  g.clip();
  
  if (flt && flt.css && flt.css !== 'none') {
    try { g.filter = flt.css; } catch (_) {}
  }
  g.drawImage(srcCanvas, cx, cy, cw, ch, 0, 0, targetW, targetH);
  g.filter = 'none';
  if (flt && flt.wash) { g.fillStyle = flt.wash; g.fillRect(0, 0, targetW, targetH); }
  if (flt && flt.lift) {
    const lg = g.createLinearGradient(0, 0, 0, targetH);
    lg.addColorStop(0, flt.lift); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg; g.fillRect(0, 0, targetW, targetH);
  }
  const cx2 = targetW * 0.5, cy2 = targetH * 0.5, rad = Math.hypot(targetW, targetH) * 0.54;
  const vg = g.createRadialGradient(cx2, cy2, rad * 0.42, cx2, cy2, rad);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(8,10,12,${(flt && flt.vig) || 0.08})`);
  g.fillStyle = vg; g.fillRect(0, 0, targetW, targetH);
  g.restore();
  
  // Footer Telemetry
  g.textAlign = 'left';
  g.fillStyle = '#201911';
  g.font = '700 42px "Ma Shan Zheng", "Noto Serif SC", serif';
  g.fillText(meta.title, 60, 1280);
  g.fillStyle = '#5c4d38';
  g.font = '500 28px "Noto Serif SC", serif';
  g.fillText(meta.sub, 60, 1340);
  
  // Angler Name & Share Badge
  g.fillStyle = '#221c14';
  g.font = '600 32px "Noto Serif SC", serif';
  g.fillText(zh ? '钓手: ' + (profile.name || 'Fida Angler') : 'Angler: ' + (profile.name || 'Fida Angler'), 60, 1440);
  
  // Share Badge
  g.fillStyle = '#bfa67a';
  g.fillRect(60, 1500, 320, 60);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = '700 24px "Noto Serif SC", serif';
  g.fillText(zh ? 'fida · 扫码/网页即点即钓' : 'fida · Scan to play', 220, 1530);
  
  return out;
}

function pmCompositeExport(srcCanvas, frameId, filterId, meta, zh) {
  const sw = Math.max(320, srcCanvas.width || 1280), sh = Math.max(240, srcCanvas.height || 720);
  const flt = PM_FILTERS.find((f) => f.id === filterId) || PM_FILTERS[0];
  const out = document.createElement('canvas');
  const unit = Math.min(sw, sh);

  if (frameId === 'xuan') {
    const pad = Math.max(22, Math.round(unit * 0.042)), footH = Math.max(76, Math.round(unit * 0.135));
    out.width = sw + pad * 2; out.height = sh + pad + footH;
    const g = out.getContext('2d');
    g.fillStyle = '#f6efe0'; g.fillRect(0, 0, out.width, out.height);
    g.fillStyle = 'rgba(132,104,62,0.05)';
    for (let i = 0; i < 160; i++) g.fillRect((((i * 73) % 997) / 997) * out.width, (((i * 131) % 991) / 991) * out.height, 3, 1.2);
    g.strokeStyle = '#bfa67a'; g.lineWidth = Math.max(2, Math.round(unit * 0.003));
    g.strokeRect(Math.round(pad * 0.48), Math.round(pad * 0.48), out.width - Math.round(pad * 0.96), out.height - Math.round(pad * 0.96));
    pmDrawFilteredScene(g, srcCanvas, pad, pad, sw, sh, flt);
    g.strokeStyle = 'rgba(72,54,28,0.35)'; g.lineWidth = Math.max(1.5, Math.round(unit * 0.002));
    g.strokeRect(pad, pad, sw, sh);

    const sealS = Math.max(46, Math.round(footH * 0.68));
    pmDrawVermilionSeal(g, out.width - pad - sealS, pad + sh + Math.round((footH - sealS) * 0.5), sealS);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#201911'; g.font = `700 ${Math.max(18, Math.round(footH * 0.34))}px "Ma Shan Zheng","Noto Serif SC","Songti SC",Georgia,serif`;
    g.fillText(meta.title, pad + 4, pad + sh + footH * 0.38);
    g.fillStyle = '#5c4d38'; g.font = `500 ${Math.max(12, Math.round(footH * 0.19))}px "Noto Serif SC","Inter",Georgia,serif`;
    g.fillText(meta.sub, pad + 4, pad + sh + footH * 0.72);
    return out;
  }

  out.width = sw; out.height = sh;
  const g = out.getContext('2d');
  pmDrawFilteredScene(g, srcCanvas, 0, 0, sw, sh, flt);

  if (frameId === 'cinema') {
    const barH = clamp(Math.round((sh - Math.round(sw / 2.35)) * 0.5), Math.round(sh * 0.095), Math.round(sh * 0.18));
    g.fillStyle = '#090b0e'; g.fillRect(0, 0, sw, barH); g.fillRect(0, sh - barH, sw, barH);
    g.strokeStyle = 'rgba(222,186,112,0.52)'; g.lineWidth = Math.max(1, Math.round(unit * 0.0018));
    g.beginPath(); g.moveTo(0, barH); g.lineTo(sw, barH); g.moveTo(0, sh - barH); g.lineTo(sw, sh - barH); g.stroke();
    const sealS = Math.max(34, Math.round(barH * 0.66)), padX = Math.max(20, Math.round(sw * 0.028));
    pmDrawVermilionSeal(g, sw - padX - sealS, sh - Math.round((barH + sealS) * 0.5), sealS);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(246,236,214,0.94)'; g.font = `600 ${Math.max(14, Math.round(barH * 0.32))}px "Noto Serif SC",Georgia,serif`;
    g.fillText(`${meta.title}  ·  ANAMORPHIC 2.35:1`, padX, sh - barH * 0.62);
    g.fillStyle = 'rgba(214,198,168,0.72)'; g.font = `500 ${Math.max(11, Math.round(barH * 0.21))}px "Inter","Noto Serif SC",serif`;
    g.fillText(meta.sub, padX, sh - barH * 0.28);
    return out;
  }

  if (frameId === 'king') {
    const m = Math.max(14, Math.round(unit * 0.024)), footH = Math.max(66, Math.round(unit * 0.115));
    const footGrad = g.createLinearGradient(0, sh - footH - m, 0, sh);
    footGrad.addColorStop(0, 'rgba(12,10,8,0)'); footGrad.addColorStop(0.35, 'rgba(16,12,8,0.78)'); footGrad.addColorStop(1, 'rgba(12,9,6,0.92)');
    g.fillStyle = footGrad; g.fillRect(0, sh - footH - m, sw, footH + m);
    const goldGrad = g.createLinearGradient(0, 0, sw, sh);
    goldGrad.addColorStop(0, '#f7df9c'); goldGrad.addColorStop(0.5, '#c9973f'); goldGrad.addColorStop(1, '#f3d488');
    g.strokeStyle = goldGrad; g.lineWidth = Math.max(3, Math.round(unit * 0.005));
    g.strokeRect(m, m, sw - m * 2, sh - m * 2);
    g.lineWidth = Math.max(1.2, Math.round(unit * 0.002));
    g.strokeRect(m + 7, m + 7, sw - (m + 7) * 2, sh - (m + 7) * 2);

    const crestTxt = zh ? '👑 鎏金鱼王荣光珍藏' : '👑 CROWN TROPHY PRESTIGE';
    const crestFs = Math.max(12, Math.round(unit * 0.022));
    g.font = `700 ${crestFs}px "Noto Serif SC",Georgia,serif`;
    const cw = g.measureText(crestTxt).width + crestFs * 2.2, ch = crestFs * 1.9, cx0 = (sw - cw) * 0.5, cy0 = m + 3;
    g.fillStyle = 'rgba(24,17,9,0.90)'; g.fillRect(cx0, cy0, cw, ch);
    g.strokeStyle = '#e8c16d'; g.strokeRect(cx0, cy0, cw, ch);
    g.fillStyle = '#fde6a8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(crestTxt, sw * 0.5, cy0 + ch * 0.52);

    const sealS = Math.max(44, Math.round(footH * 0.74));
    pmDrawVermilionSeal(g, sw - m - 16 - sealS, sh - m - 12 - sealS, sealS);
    g.textAlign = 'left'; g.fillStyle = '#fce5a6';
    g.font = `700 ${Math.max(17, Math.round(footH * 0.36))}px "Ma Shan Zheng","Noto Serif SC",Georgia,serif`;
    g.fillText(meta.title, m + 18, sh - m - footH * 0.58);
    g.fillStyle = 'rgba(244,228,194,0.85)'; g.font = `500 ${Math.max(12, Math.round(footH * 0.21))}px "Noto Serif SC","Inter",serif`;
    g.fillText(meta.sub, m + 18, sh - m - footH * 0.24);
    return out;
  }

  const sealS = Math.max(38, Math.round(unit * 0.068)), pad = Math.max(16, Math.round(unit * 0.03));
  const bx = sw - pad - sealS, by = sh - pad - sealS;
  pmDrawVermilionSeal(g, bx, by, sealS);
  g.save(); g.textAlign = 'right'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.62)'; g.shadowBlur = 5;
  g.fillStyle = 'rgba(252,246,234,0.94)'; g.font = `600 ${Math.max(14, Math.round(unit * 0.025))}px "Noto Serif SC",Georgia,serif`;
  g.fillText(meta.title, bx - 12, by + sealS * 0.36);
  g.fillStyle = 'rgba(238,230,214,0.82)'; g.font = `500 ${Math.max(11, Math.round(unit * 0.017))}px "Inter","Noto Serif SC",serif`;
  g.fillText(meta.sub, bx - 12, by + sealS * 0.72);
  g.restore();
  return out;
}

export function openPhotoMode({ game, ui, context = null } = {}) {
  if (typeof document === 'undefined' || !game) return null;
  if (activeSession) activeSession.close();
  if (ui && ui.photo && ui.photo.on && typeof ui.photo.toggle === 'function') ui.photo.toggle(false);
  pmEnsureStyles();

  const zh = () => (!profile.settings || profile.settings.lang !== 'en');
  const glCanvas = (game.engine && game.engine.renderer && game.engine.renderer.domElement) || document.getElementById('gl');
  const savedCanvasFilter = glCanvas ? glCanvas.style.filter : '';
  const savedUiBlock = !!game.uiBlock, savedUiBlockAq = !!game.uiBlockAq;
  const savedPaused = !!game.paused, savedPhoto = game.photo || null;

  const isReveal = game.state === 'reveal' && game.view !== 'aquarium';
  const isAquarium = game.view === 'aquarium';
  const isSwim = !isReveal && !isAquarium;
  const revealMixU = (isReveal && game.reveal && game.reveal.pass && game.reveal.pass.mixMat) ? game.reveal.pass.mixMat.uniforms : null;
  const savedRevealDim = revealMixU && revealMixU.uDim ? revealMixU.uDim.value : null;
  if (revealMixU && revealMixU.uDim) revealMixU.uDim.value = 1.0;
  const blobUrls = new Set();

  let swimSaved = null;
  if (isSwim && game.camera) {
    const cam = game.camera;
    const eul = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
    swimSaved = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov, yaw: eul.y, pitch: eul.x };
    let yawT = eul.y, pitchT = eul.x, fovT = clamp(cam.fov || 50, 22, 75);
    game.paused = true;
    game.photo = {
      on: true,
      update(dt, inp) {
        const sdt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
        const keys = inp && inp.keys;
        const keyYaw = ((keys && (keys.has('KeyA') || keys.has('ArrowLeft'))) ? 1 : 0) - ((keys && (keys.has('KeyD') || keys.has('ArrowRight'))) ? 1 : 0);
        const keyPitch = ((keys && (keys.has('KeyW') || keys.has('ArrowUp'))) ? 1 : 0) - ((keys && (keys.has('KeyS') || keys.has('ArrowDown'))) ? 1 : 0);
        const keyZoom = ((keys && (keys.has('KeyE') || keys.has('Equal') || keys.has('NumpadAdd'))) ? -1 : 0) + ((keys && (keys.has('KeyQ') || keys.has('Minus') || keys.has('NumpadSubtract'))) ? 1 : 0);
        if (inp && (inp.down || inp.right)) {
          yawT -= (inp.dx || 0) * 0.0042;
          pitchT = clamp(pitchT - (inp.dy || 0) * 0.0038, -1.22, 1.22);
        }
        if (keyYaw) yawT += keyYaw * sdt * 1.28;
        if (keyPitch) pitchT = clamp(pitchT + keyPitch * sdt * 0.96, -1.22, 1.22);
        if (inp && inp.wheel) fovT = clamp(fovT + inp.wheel * 2.4, 22, 75);
        if (keyZoom) fovT = clamp(fovT + keyZoom * sdt * 32, 22, 75);
        swimSaved.yaw = damp(swimSaved.yaw, yawT, 16, sdt);
        swimSaved.pitch = damp(swimSaved.pitch, pitchT, 16, sdt);
        const floorY = game.spot && typeof game.spot.heightFn === 'function' ? game.spot.heightFn(swimSaved.pos.x, swimSaved.pos.z) : -1e9;
        const waterY = game.water && typeof game.water.heightAt === 'function' ? game.water.heightAt(swimSaved.pos.x, swimSaved.pos.z, game.time || 0) : -1e9;
        const deckY = game.spot && game.spot.boat && game.spot.angler && Number.isFinite(game.spot.angler.y)
          ? game.spot.angler.y - 1.58
          : -1e9;
        swimSaved.pos.y = Math.max(swimSaved.pos.y, floorY + 0.08, waterY + 0.08, deckY + 0.08);
        cam.position.copy(swimSaved.pos);
        cam.rotation.set(swimSaved.pitch, swimSaved.yaw, 0, 'YXZ');
        cam.fov = damp(cam.fov, fovT, 12, sdt);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
      }
    };
  }
  game.uiBlock = false; game.uiBlockAq = false;
  document.body.classList.add('fida-pm-active');

  const initMeta = pmResolveMeta(game, context, zh());
  const state = { open: true, frame: isReveal ? (initMeta.isKing ? 'king' : 'xuan') : (initMeta.isKing ? 'king' : 'raw'), filter: 'natural', lastDataUrl: '' };

  const rootEl = document.createElement('div'); rootEl.id = 'fida-pm-root';
  const tintEl = document.createElement('div'); tintEl.className = 'fida-pm-tint';
  const frameEl = document.createElement('div'); frameEl.className = 'fida-pm-frame';
  const flashEl = document.createElement('div'); flashEl.className = 'fida-pm-flash';
  const topHint = document.createElement('div'); topHint.className = 'fida-pm-top';
  const dockEl = document.createElement('div'); dockEl.className = 'fida-pm-dock';
  const stopDockEvent = (e) => e.stopPropagation();
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click']) {
    dockEl.addEventListener(ev, stopDockEvent);
  }
  rootEl.append(tintEl, frameEl, flashEl, topHint, dockEl);
  document.body.appendChild(rootEl);

  const sealBadgeHtml = '<span class="fida-pm-seal-tag" aria-hidden="true"><span>珍</span><span>渔</span><span>藏</span><span>乐</span></span>';

  function syncLiveOverlay() {
    const z = zh(), meta = pmResolveMeta(game, context, z);
    const flt = PM_FILTERS.find((f) => f.id === state.filter) || PM_FILTERS[0];
    if (glCanvas) glCanvas.style.filter = flt.css;
    tintEl.style.background = flt.wash ? `radial-gradient(circle at 50% 50%, ${flt.lift || 'transparent'} 20%, ${flt.wash} 100%)` : 'none';
    topHint.textContent = z
      ? '📸 纪念摄影棚 · 拖拽/触控旋转 · WASD/方向键微调 · 滚轮/QE 缩放 · Esc 退出'
      : '📸 3D Photo Studio · Drag/Touch Orbit · WASD/Arrows Nudge · Scroll/QE Zoom · Esc';

    frameEl.className = `fida-pm-frame f-${state.frame}`;
    if (state.frame === 'raw') {
      frameEl.innerHTML = '<i class="pm-corner c-tl"></i><i class="pm-corner c-tr"></i><i class="pm-corner c-bl"></i><i class="pm-corner c-br"></i>';
    } else if (state.frame === 'xuan') {
      frameEl.innerHTML = `<div class="pm-xuan-bar"><div><b style="font-size:15px;display:block">${pmEsc(meta.title)}</b><span style="font-size:11.5px;opacity:.76">${pmEsc(meta.sub)}</span></div>${sealBadgeHtml}</div>`;
    } else if (state.frame === 'cinema') {
      frameEl.innerHTML = `<div class="pm-bar-top"></div><div class="pm-bar-bot"><div><b style="font-size:13.5px;display:block">${pmEsc(meta.title)} · 2.35:1</b><span style="font-size:11px;opacity:.72">${pmEsc(meta.sub)}</span></div>${sealBadgeHtml}</div>`;
    } else {
      frameEl.innerHTML = `<div class="pm-king-crest">${z ? '👑 鎏金鱼王荣光框' : '👑 CROWN TROPHY PRESTIGE'}</div>`;
    }

    dockEl.innerHTML = '';
    const rFrames = document.createElement('div'); rFrames.className = 'fida-pm-row';
    for (const fr of PM_FRAMES) {
      const b = document.createElement('button'); b.type = 'button';
      b.className = `fida-pm-pill${state.frame === fr.id ? ' on' : ''}`;
      b.dataset.pmFrame = fr.id; b.textContent = z ? fr.zh : fr.en;
      b.onclick = () => { sfx.click && sfx.click(); state.frame = fr.id; syncLiveOverlay(); };
      rFrames.appendChild(b);
    }
    const rActs = document.createElement('div'); rActs.className = 'fida-pm-row';
    for (const fl of PM_FILTERS) {
      const b = document.createElement('button'); b.type = 'button';
      b.className = `fida-pm-pill${state.filter === fl.id ? ' on' : ''}`;
      b.dataset.pmFilter = fl.id; b.textContent = z ? fl.zh : fl.en;
      b.onclick = () => { sfx.click && sfx.click(); state.filter = fl.id; syncLiveOverlay(); };
      rActs.appendChild(b);
    }
    const spc = document.createElement('div'); spc.className = 'fida-pm-spacer';
    const shotBtn = document.createElement('button'); shotBtn.type = 'button';
    shotBtn.className = 'fida-pm-shot'; shotBtn.dataset.pmShot = '1';
    shotBtn.textContent = z ? '📸 快门保存高清美图' : '📸 Capture HD Photo';
    shotBtn.onclick = () => capture();
    
    const posterBtn = document.createElement('button'); posterBtn.type = 'button';
    posterBtn.className = 'fida-pm-shot'; posterBtn.style.background = 'linear-gradient(135deg,#c69b2c,#9e7419)'; posterBtn.style.boxShadow = '0 6px 18px rgba(182,146,34,.45)';
    posterBtn.textContent = z ? '📜 晒鱼战报竖版海报' : '📜 Export Vertical Share Card';
    posterBtn.onclick = () => capturePoster();
    
    const exitBtn = document.createElement('button'); exitBtn.type = 'button';
    exitBtn.className = 'fida-pm-exit'; exitBtn.dataset.pmClose = '1';
    exitBtn.textContent = z ? '✕ 退出摄影' : '✕ Exit';
    exitBtn.onclick = () => { sfx.click && sfx.click(); close(); };
    rActs.append(spc, shotBtn, posterBtn, exitBtn);
    dockEl.append(rFrames, rActs);
  }

  function capture(opts = null) {
    if (!state.open || !glCanvas) return '';
    const z = zh(), meta = pmResolveMeta(game, context, z);
    const wantSyncReturn = Boolean(opts && opts.download === false);
    flashEl.classList.add('fire');
    requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('fire')));
    if (game.engine && game.engine.grade && game.engine.grade.uniforms && game.engine.grade.uniforms.uFlash) {
      game.engine.grade.uniforms.uFlash.value = 0.42;
    }
    if (sfx && sfx.chime) sfx.chime();
    else if (sfx && sfx.click) sfx.click();
    if (ui && typeof ui.toast === 'function') ui.toast(z ? '📸 已定格并保存高清纪念美图！' : '📸 HD souvenir photo saved!');

    if (!wantSyncReturn && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const snapFrame = state.frame, snapFilter = state.filter;
      window.requestAnimationFrame(() => {
        if (!glCanvas) return;
        if (typeof game.render === 'function') game.render();
        const outCanvas = pmCompositeExport(glCanvas, snapFrame, snapFilter, meta, z);
        if (typeof outCanvas.toBlob === 'function') {
          outCanvas.toBlob((blob) => {
            if (!blob) return;
            const blobUrl = URL.createObjectURL(blob);
            state.lastDataUrl = blobUrl;
            blobUrls.add(blobUrl);
            window.__fidaLastPhotoUrl = blobUrl;
            const a = document.createElement('a');
            a.href = blobUrl; a.download = `fida-photo-${meta.slug}-${Date.now()}.png`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
          }, 'image/png');
        } else {
          const fallbackUrl = outCanvas.toDataURL('image/png');
          state.lastDataUrl = fallbackUrl;
          window.__fidaLastPhotoUrl = fallbackUrl;
        }
      });
      return 'blob:pending';
    }

    if (typeof game.render === 'function') game.render();
    const outCanvas = pmCompositeExport(glCanvas, state.frame, state.filter, meta, z);
    const dataUrl = outCanvas.toDataURL('image/png');
    state.lastDataUrl = dataUrl;
    if (typeof window !== 'undefined') window.__fidaLastPhotoUrl = dataUrl;
    if (!opts || opts.download !== false) {
      const a = document.createElement('a');
      a.href = dataUrl; a.download = `fida-photo-${meta.slug}-${Date.now()}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    }
    return dataUrl;
  }

  function capturePoster(opts = null) {
    if (!state.open || !glCanvas) return '';
    const z = zh(), meta = pmResolveMeta(game, context, z);
    const wantSyncReturn = Boolean(opts && opts.download === false);

    flashEl.classList.add('fire');
    requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('fire')));
    if (game.engine && game.engine.grade && game.engine.grade.uniforms && game.engine.grade.uniforms.uFlash) {
      game.engine.grade.uniforms.uFlash.value = 0.42;
    }
    if (sfx && sfx.chime) sfx.chime();
    else if (sfx && sfx.click) sfx.click();
    if (ui && typeof ui.toast === 'function') ui.toast(z ? '📜 已生成竖版战报海报！' : '📜 Vertical Share Poster generated!');

    const bake = () => {
      if (typeof game.render === 'function') game.render();
      const outCanvas = pmCompositePoster(glCanvas, state.filter, meta, z);
      const dataUrl = outCanvas.toDataURL('image/png');
      state.lastDataUrl = dataUrl;
      if (typeof window !== 'undefined') window.__fidaLastPhotoUrl = dataUrl;
      if (!wantSyncReturn) {
        const a = document.createElement('a');
        a.href = dataUrl; a.download = `fida-poster-${meta.slug}-${Date.now()}.png`;
        document.body.appendChild(a); a.click(); a.remove();
      }
      return dataUrl;
    };

    if (!wantSyncReturn && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => { if (glCanvas) bake(); });
      return 'blob:pending';
    }
    return bake();
  }

  function onKeyDown(e) {
    if (state.open && e.key === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      sfx.click && sfx.click(); close();
    }
  }

  function close() {
    if (!state.open) return;
    state.open = false;
    window.removeEventListener('keydown', onKeyDown, true);
    document.body.classList.remove('fida-pm-active');
    if (glCanvas) glCanvas.style.filter = savedCanvasFilter;
    if (revealMixU && revealMixU.uDim && savedRevealDim != null) revealMixU.uDim.value = savedRevealDim;
    if (isSwim && swimSaved && game.camera) {
      game.photo = savedPhoto; game.paused = savedPaused;
      game.camera.position.copy(swimSaved.pos); game.camera.quaternion.copy(swimSaved.quat);
      game.camera.fov = swimSaved.fov; game.camera.updateProjectionMatrix(); game.camera.updateMatrixWorld();
    }
    game.uiBlock = savedUiBlock;
    game.uiBlockAq = savedUiBlockAq;
    blobUrls.forEach((url) => {
      try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
    });
    blobUrls.clear();
    rootEl.remove();
    if (activeSession === api) activeSession = null;
    if (typeof window !== 'undefined' && window.__fidaPhotoStudio === api) window.__fidaPhotoStudio = null;
  }

  window.addEventListener('keydown', onKeyDown, true);
  syncLiveOverlay();

  const api = {
    close, capture, capturePoster,
    setFrame(id) { if (PM_FRAMES.some((f) => f.id === id)) { state.frame = id; syncLiveOverlay(); } return state.frame; },
    setFilter(id) { if (PM_FILTERS.some((f) => f.id === id)) { state.filter = id; syncLiveOverlay(); } return state.filter; },
    getLastDataUrl: () => state.lastDataUrl,
    getState: () => ({ ...state })
  };
  activeSession = api;
  if (typeof window !== 'undefined') window.__fidaPhotoStudio = api;
  return api;
}
