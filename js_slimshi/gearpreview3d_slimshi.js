import * as THREE from 'three';
import { getSharedAuxRenderer } from './core_slimshi.js';
import { createRod as createRod3D, resolveRodVisualProfile } from './rod_slimshi.js';
import { reelFor, flyReel, buildReelSpecForTheme } from './reels_slimshi.js';
import { createFloat, createLure, hookMesh, lureEye, splitRing } from './tackle_slimshi.js';
import { createFly, iceJig, springBobber } from './tackle2_slimshi.js';
import { pencilLure, seaPopper, liveRig, circleHook } from './seagear_slimshi.js';
import { createLandingNet } from './net_slimshi.js';
import { createSeaGaff, createHarpoonRig } from './gaff_slimshi.js';
import { buildFish } from './fish_slimshi.js';
import { applyOptionalCustomStem, customNormalTex, gearCoutureCardUrl } from './customtex_slimshi.js';

const STUDIO_BY_RENDERER = new WeakMap();
const V3 = new THREE.Vector3();
const V3B = new THREE.Vector3();
const BOX = new THREE.Box3();
const COLOR = new THREE.Color();
const LOOK = new THREE.Vector3();
const DIR = new THREE.Vector3();
const FRAME = new THREE.Vector3();
const CUSTOM_ASSET_ROOT = new URL('../assets_slimshi/custom_slimshi/', import.meta.url);

function noOpStudio() {
  return {
    attachThumbnail(host, desc) {
      if (!host) return;
      if (paintStillFigure(host, desc, 'thumb')) return;
      host.innerHTML = '';
      host.append(document.createTextNode((desc && desc.emoji) || '🎣'));
    },
    mountStage(host, desc) {
      let view = 'still';
      if (!host) return { setDescriptor() {}, setStillUrl() {}, setView(v) { view = v === '3d' ? '3d' : 'still'; }, getView() { return view; }, destroy() {} };
      host.innerHTML = '';
      const viewport = document.createElement('div');
      viewport.className = 'arm-stage-viewport';
      const still = document.createElement('div');
      still.className = 'arm-preview-still';
      viewport.append(still);
      host.append(viewport);
      host.dataset.previewView = view;
      paintStillFigure(still, desc, 'stage', { stageHost: host });
      return {
        setDescriptor(next, opts = {}) { paintStillFigure(still, next, 'stage', { ...opts, stageHost: host }); },
        setStillUrl(url, alt = '') { syncStageStillUrl(still, url, alt, host); },
        setView(v) {
          view = v === '3d' ? '3d' : 'still';
          host.dataset.previewView = view;
        },
        getView() { return view; },
        destroy() {
          if (still && still._fadeTimer) {
            clearTimeout(still._fadeTimer);
            still._fadeTimer = 0;
          }
          host.innerHTML = '';
        }
      };
    }
  };
}

function hex(color, fallback = '#e7f2fb') {
  try {
    if (typeof color === 'number') return `#${color.toString(16).padStart(6, '0')}`;
    if (typeof color === 'string' && color) return color;
  } catch (_) {}
  return fallback;
}

function lineColorForStrength(strength = 10) {
  if (strength >= 120) return 0x86e8ff;
  if (strength >= 80) return 0xffd86d;
  if (strength >= 40) return 0x58d39f;
  if (strength >= 20) return 0x6ab7ff;
  return 0xf4a7b8;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function rodBadgeLabel(theme) {
  if (!theme || !theme.id) return 'M';
  if (theme.id === 'TAI_SHORT') return '3.6-4.5m';
  if (theme.id === 'TAI_MID') return '4.8-6.3m';
  if (theme.id === 'TAI_LONG') return '6.3m+';
  return theme.id;
}

function rodCurvePreset(type = 'progressive') {
  switch (type) {
    case 'parabolic': return { s: [0.08, 0.80], c1: [0.26, 0.14], c2: [0.58, 0.10], e: [0.92, 0.82] };
    case 'round': return { s: [0.09, 0.79], c1: [0.28, 0.20], c2: [0.61, 0.16], e: [0.91, 0.80] };
    case 'supple': return { s: [0.09, 0.80], c1: [0.30, 0.26], c2: [0.64, 0.20], e: [0.92, 0.80] };
    case 'fast': return { s: [0.10, 0.80], c1: [0.40, 0.64], c2: [0.74, 0.20], e: [0.92, 0.78] };
    case 'extra-fast': return { s: [0.11, 0.81], c1: [0.50, 0.73], c2: [0.80, 0.28], e: [0.92, 0.76] };
    case 'tanago': return { s: [0.08, 0.83], c1: [0.23, 0.30], c2: [0.64, 0.24], e: [0.93, 0.81] };
    case 'cannon': return { s: [0.11, 0.81], c1: [0.46, 0.72], c2: [0.84, 0.42], e: [0.93, 0.78] };
    default: return { s: [0.10, 0.81], c1: [0.34, 0.48], c2: [0.70, 0.20], e: [0.92, 0.79] };
  }
}

function customAssetUrl(file) {
  if (!file) return '';
  try {
    return new URL(file, CUSTOM_ASSET_ROOT).href;
  } catch (_) {
    return `./assets_slimshi/custom_slimshi/${file}`;
  }
}

function formatMeters(length) {
  const n = Number(length || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `${n.toFixed(n < 1 ? 2 : 1)}m`;
}

export function descriptorBadges(desc = {}) {
  const meta = desc.meta || {};
  const out = { eyebrow: '', primary: '', secondary: '', curveTheme: null };
  if (desc.family === 'rod') {
    const theme = resolveRodVisualProfile({ ...(meta.rodSpec || {}), actionId: meta.actionId });
    const mode = meta.mode || 'tai';
    out.eyebrow = mode === 'sea' ? 'OFFSHORE ROD' : mode === 'lure' ? 'LURE ROD' : mode === 'fly' ? 'FLY ROD' : mode === 'ice' ? 'ICE ROD' : 'TAI ROD';
    out.primary = [formatMeters(meta.rodSpec && meta.rodSpec.length), theme && (theme.id || theme.badgeLabel || meta.actionId)].filter(Boolean).join(' · ');
    out.secondary = [meta.reelKind === 'conv' ? 'CONVENTIONAL' : meta.reelKind === 'bait' ? 'BAITCAST' : meta.reelKind === 'fly' ? 'LARGE ARBOR' : 'SPINNING', meta.lineStrength ? `${meta.lineStrength}kg` : ''].filter(Boolean).join(' · ');
    out.curveTheme = theme || null;
    return out;
  }
  if (desc.family === 'reel') {
    if (meta.stage === 'line') {
      out.eyebrow = 'LINE SPOOL';
      out.primary = (meta.lineId === 'l20' || (meta.lineId && /fluoro|fc|leader/i.test(meta.lineId)))
        ? 'FLUOROCARBON'
        : (meta.lineStrength || 0) >= 20
          ? 'PE 8X BRAID'
          : 'NYLON MONO';
      out.secondary = meta.lineStrength ? `${meta.lineStrength}kg TEST` : '';
      return out;
    }
    out.eyebrow = meta.kind === 'conv' ? 'OFFSHORE REEL' : meta.kind === 'bait' ? 'BAITCAST REEL' : meta.kind === 'fly' ? 'FLY REEL' : 'SPINNING REEL';
    out.primary = meta.kind === 'conv' ? 'DRUM FRAME' : meta.kind === 'bait' ? 'LOW PROFILE' : meta.kind === 'fly' ? 'LARGE ARBOR' : 'LONG STROKE';
    out.secondary = meta.lineStrength ? `${meta.lineStrength}kg SPOOL` : '';
    return out;
  }
  if (desc.family === 'float-rig' || desc.family === 'float') {
    out.eyebrow = 'FLOAT RIG';
    out.primary = meta.hookName || 'HERABUNA SET';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'sea-rig') {
    out.eyebrow = 'OFFSHORE RIG';
    out.primary = meta.hookName || 'CIRCLE RIG';
    out.secondary = meta.sabiki ? 'SABIKI READY' : 'LIVE BAIT LEADER';
    return out;
  }
  if (desc.family === 'ice-rig') {
    out.eyebrow = 'ICE RIG';
    out.primary = meta.hookName || 'MORMYSHKA';
    out.secondary = 'SPRING BOBBER';
    return out;
  }
  if (desc.family === 'hook') {
    out.eyebrow = meta.mode === 'sea' ? 'HOOK RIG' : meta.mode === 'ice' ? 'ICE JIG' : 'HOOK DETAIL';
    out.primary = meta.hookName || desc.title || 'HOOK';
    out.secondary = meta.sabiki ? 'SABIKI' : desc.subtitle || '';
    return out;
  }
  if (desc.family === 'lure') {
    out.eyebrow = meta.lureId === 'jig' ? 'METAL JIG' : meta.lureId === 'popper' || meta.lureId === 'pencil' || meta.lureId === 'sea-popper' ? 'TOPWATER' : 'LURE';
    out.primary = desc.title || 'LURE';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'fly') {
    out.eyebrow = 'STREAM FLY';
    out.primary = desc.title || 'FLY';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'live-bait') {
    out.eyebrow = meta.bucket ? 'LIVE BAIT BUCKET' : 'LIVE BAIT';
    out.primary = desc.title || 'LIVE BAIT';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'market') {
    out.eyebrow = 'SEAFOOD MARKET';
    out.primary = desc.title || 'SEAFOOD';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'chum') {
    out.eyebrow = 'GROUNDBAIT CHUM';
    out.primary = desc.title || 'CHUM';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'topups' || desc.family === 'supply') {
    out.eyebrow = desc.family === 'topups' || meta.supplyId === 'topups' ? 'ANGLER BOUNTY' : 'TACKLE SUPPLY';
    out.primary = desc.title || 'SUPPLY';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'bait') {
    out.eyebrow = meta.baitId === 'bucket' ? 'AERATED BUCKET' : 'NATURAL BAIT';
    out.primary = desc.title || 'BAIT';
    out.secondary = desc.subtitle || '';
    return out;
  }
  if (desc.family === 'landing') {
    out.eyebrow = 'LANDING TOOL';
    out.primary = desc.title || 'LANDING';
    out.secondary = meta.kind === 'net' ? 'SILICONE CRADLE' : meta.kind === 'gaff' ? '316 GAFF' : meta.kind === 'harpoon' ? 'BRONZE HARPOON' : 'NET / GAFF / HARPOON';
    return out;
  }
  out.eyebrow = 'TACKLE STUDIO';
  out.primary = desc.title || '';
  out.secondary = desc.subtitle || '';
  return out;
}

const DEX_LIVE_STEMS = new Set([
  'topmouth', 'sharpbelly', 'loach', 'crucian', 'prawn',
  'sardine', 'horsemackerel', 'mackerel', 'crab', 'squid', 'scallop',
  'carp', 'grasscarp', 'bream', 'tilapia', 'bighead', 'bass', 'culter',
  'mandarin', 'snakehead', 'koi', 'goldenkoi', 'blackcarp', 'rainbow',
  'browntrout', 'char', 'salmon', 'pike', 'perch', 'walleye', 'burbot',
  'catfish', 'yellowtail', 'seabass', 'seabream', 'grouper', 'skipjack',
  'hairtail', 'bluefin', 'marlin', 'giant'
]);

function studioRodTint(meta = {}) {
  const spec = meta.rodSpec || {};
  const kind = String(spec.kind || meta.mode || '').toLowerCase();
  const act = String(meta.actionId || meta.powerId || spec.actionId || '').toLowerCase();
  if (kind === 'fly' || meta.mode === 'fly') {
    if (act === 'w3') return { blankColor: 0xc48a3a, wrapColor: 0x7a1824 };
    if (act === 'w8') return { blankColor: 0x0c6b78, wrapColor: 0x16343c };
    return { blankColor: 0x0f5c3a, wrapColor: 0xd4b24a };
  }
  if (kind === 'inline' || meta.mode === 'ice') {
    if (act === 'ul') return { blankColor: 0x1a1c20, wrapColor: 0x6a3aa0 };
    if (act === 'm') return { blankColor: 0x14161a, wrapColor: 0x1a6fe8 };
    return { blankColor: 0x16181c, wrapColor: 0xe45c14 };
  }
  return null;
}

function stillFileForDesc(desc = {}) {
  const meta = desc.meta || {};
  if (desc.family === 'rod') {
    if (meta.mode === 'sea') return 'gear_card_rod_sea_heavy_slimshi.jpg';
    if (meta.mode === 'lure') return 'gear_card_rod_lure_custom_slimshi.jpg';
    if (meta.mode === 'fly' || meta.mode === 'ice') return 'gear_card_rod_fly_ice_slimshi.jpg';
    return 'gear_card_rod_tai_master_slimshi.jpg';
  }
  if (desc.family === 'reel') {
    if (meta.stage === 'line') {
      if (meta.lineId === 'l20' || (meta.lineId && /fluoro|fc|leader/i.test(meta.lineId))) {
        return 'gear_card_line_fluorocarbon_leader_slimshi.jpg';
      }
      if ((meta.lineStrength || 0) >= 20) return 'gear_card_line_pe_8braid_spool_slimshi.jpg';
      return 'gear_card_line_nylon_monofilament_slimshi.jpg';
    }
    if (meta.kind === 'conv') return 'gear_card_reel_sea_saltiga_drum_slimshi.jpg';
    if (meta.kind === 'bait') return 'gear_card_reel_baitcast_antares_slimshi.jpg';
    if (meta.kind === 'fly') return 'gear_card_reel_fly_large_arbor_slimshi.jpg';
    return 'gear_card_reel_spinning_stella_slimshi.jpg';
  }
  if (desc.family === 'float-rig' || desc.family === 'float') {
    if (meta.sabiki) return 'gear_card_sea_circle_rig_slimshi.jpg';
    return 'gear_card_float_herabuna_set_slimshi.jpg';
  }
  if (desc.family === 'sea-rig') return 'gear_card_sea_circle_rig_slimshi.jpg';
  if (desc.family === 'ice-rig') return 'gear_card_ice_jig_mormyshka_slimshi.jpg';
  if (desc.family === 'hook') {
    if (meta.mode === 'sea' || meta.sabiki) return 'gear_card_sea_circle_rig_slimshi.jpg';
    if (meta.mode === 'ice') return 'gear_card_ice_jig_mormyshka_slimshi.jpg';
    if (meta.mode === 'fly') return 'gear_card_fly_dry_nymph_slimshi.jpg';
    return 'gear_card_float_herabuna_set_slimshi.jpg';
  }
  if (desc.family === 'lure') {
    if (meta.lureId === 'spinner' || meta.lureId === 'spoon') return 'gear_card_lure_spinner_spoon_slimshi.jpg';
    if (meta.lureId === 'vib' || meta.lureId === 'softbait') return 'gear_card_lure_vib_softbait_slimshi.jpg';
    if (meta.lureId === 'popper' || meta.lureId === 'pencil' || meta.lureId === 'sea-popper') return 'gear_card_lure_popper_topwater_slimshi.jpg';
    if (meta.lureId === 'jig') return 'gear_card_sea_knife_jig_slimshi.jpg';
    return 'gear_card_lure_minnow_jerkbait_slimshi.jpg';
  }
  if (desc.family === 'fly') return 'gear_card_fly_dry_nymph_slimshi.jpg';
  if (desc.family === 'chum') return 'gear_bait_corn_dough_pair_macro_slimshi.jpg';
  if (desc.family === 'topups' || (desc.family === 'supply' && meta.supplyId === 'topups')) {
    return 'buff_emblem_wealth_bounty_slimshi.jpg';
  }
  if (desc.family === 'supply') return 'gear_card_bait_live_bucket_slimshi.jpg';
  if (desc.family === 'market') {
    const mid = String(meta.marketId || meta.baitId || '').toLowerCase();
    if (DEX_LIVE_STEMS.has(mid)) return `dex_${mid}_slimshi.jpg`;
    return 'gear_card_bait_live_bucket_slimshi.jpg';
  }
  if (desc.family === 'bait') {
    if (meta.baitId === 'worm') return 'gear_bait_nightcrawler_macro_slimshi.jpg';
    if (meta.baitId === 'red') return 'gear_bait_bloodworm_cluster_macro_slimshi.jpg';
    if (meta.baitId === 'corn' || meta.baitId === 'dough' || meta.baitId === 'chum') {
      return 'gear_bait_corn_dough_pair_macro_slimshi.jpg';
    }
    if (meta.baitId && DEX_LIVE_STEMS.has(meta.baitId)) return `dex_${meta.baitId}_slimshi.jpg`;
    return 'gear_card_bait_live_bucket_slimshi.jpg';
  }
  if (desc.family === 'live-bait') {
    if (meta.liveId && DEX_LIVE_STEMS.has(meta.liveId)) return `dex_${meta.liveId}_slimshi.jpg`;
    return 'gear_card_bait_live_bucket_slimshi.jpg';
  }
  if (desc.family === 'landing') {
    if (meta.kind === 'auto') return 'gear_landing_swing_lift_carbon_slimshi.jpg';
    if (meta.kind === 'net') return 'gear_card_tool_silicone_net_slimshi.jpg';
    return 'gear_card_tool_gaff_316_slimshi.jpg';
  }
  return 'gear_card_rod_tai_master_slimshi.jpg';
}

export function stillAssetForDescriptor(desc = {}) {
  if (!desc) return customAssetUrl('gear_card_rod_tai_master_slimshi.jpg');
  if (desc.coutureUrl) return desc.coutureUrl;
  const rawCouture = gearCoutureCardUrl({ family: desc.family, key: desc.key, ...(desc.meta || {}) });
  if (rawCouture) {
    try {
      return new URL(String(rawCouture).replace(/^\.\//, '../'), import.meta.url).href;
    } catch (_) {
      return rawCouture;
    }
  }
  const fallbackFile = stillFileForDesc(desc) || 'gear_card_rod_tai_master_slimshi.jpg';
  return customAssetUrl(fallbackFile);
}

export function buildCurveBadge(theme) {
  if (!theme) return null;
  const curve = rodCurvePreset(theme.badgeCurve);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 64 24');
  svg.setAttribute('aria-hidden', 'true');
  const glow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const d = `M ${curve.s[0] * 64} ${curve.s[1] * 24} C ${curve.c1[0] * 64} ${curve.c1[1] * 24}, ${curve.c2[0] * 64} ${curve.c2[1] * 24}, ${curve.e[0] * 64} ${curve.e[1] * 24}`;
  glow.setAttribute('d', d);
  glow.setAttribute('fill', 'none');
  glow.setAttribute('stroke', theme.badgeGlow || 'rgba(47,111,174,.32)');
  glow.setAttribute('stroke-width', '5');
  glow.setAttribute('stroke-linecap', 'round');
  glow.setAttribute('opacity', '0.28');
  line.setAttribute('d', d);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#2a6aa6');
  line.setAttribute('stroke-width', '2.2');
  line.setAttribute('stroke-linecap', 'round');
  svg.append(glow, line);
  return svg;
}

export function studioToneForUrl(url) {
  const s = String(url || '');
  return (s.includes('gold_sode') || s.includes('night_luminous')) ? 'slate' : 'light';
}

function syncStageStillUrl(stillHost, nextSrc, altText = '', stageHost = null) {
  if (!stillHost || !nextSrc) return false;
  const tone = studioToneForUrl(nextSrc);
  stillHost.dataset.studioTone = tone;
  if (stageHost) stageHost.dataset.studioTone = tone;

  let prevImg = stillHost.querySelector(':scope > img.arm-preview-still-prev');
  let currImg = stillHost.querySelector(':scope > img.arm-preview-still-img');
  if (!prevImg || !currImg) {
    stillHost.innerHTML = '';
    prevImg = document.createElement('img');
    prevImg.className = 'arm-preview-still-prev';
    prevImg.alt = '';
    prevImg.decoding = 'async';
    prevImg.setAttribute('aria-hidden', 'true');
    currImg = document.createElement('img');
    currImg.className = 'arm-preview-still-img';
    currImg.decoding = 'async';
    currImg.loading = 'eager';
    stillHost.append(prevImg, currImg);
  }

  const prevSrc = stillHost._lastSrc || '';
  currImg.alt = altText || 'gear showcase';
  if (prevSrc && prevSrc === nextSrc && currImg.getAttribute('src') === nextSrc) {
    return true;
  }

  if (stillHost._fadeTimer) {
    clearTimeout(stillHost._fadeTimer);
    stillHost._fadeTimer = 0;
  }

  if (prevSrc && prevSrc !== nextSrc) {
    if (prevImg.getAttribute('src') !== prevSrc) prevImg.src = prevSrc;
    prevImg.classList.add('is-visible');
    currImg.classList.remove('is-entering');
    currImg.style.animation = 'none';
    currImg.src = nextSrc;
    void currImg.offsetWidth;
    currImg.style.animation = '';
    currImg.classList.add('is-entering');
    const clearPrev = () => {
      prevImg.classList.remove('is-visible');
    };
    stillHost._fadeTimer = setTimeout(() => {
      stillHost._fadeTimer = 0;
      if (currImg.complete && currImg.naturalWidth > 0) clearPrev();
      else currImg.addEventListener('load', clearPrev, { once: true });
    }, 285);
  } else {
    if (currImg.getAttribute('src') !== nextSrc) currImg.src = nextSrc;
    if (!prevSrc) prevImg.classList.remove('is-visible');
  }
  stillHost._lastSrc = nextSrc;
  return true;
}

function paintStillFigure(host, desc, variant = 'thumb', opts = {}) {
  if (!host || !desc) return false;
  const src = desc.coutureUrl || stillAssetForDescriptor(desc);
  if (!src) return false;
  host.style.setProperty('--arm-preview-accent', hex(desc.accent));
  if (variant === 'stage') {
    return syncStageStillUrl(host, src, desc.title || 'gear showcase', opts.stageHost || host.closest('.arm-preview-canvas-wrap'));
  }
  const tone = studioToneForUrl(src);
  host.dataset.studioTone = tone;
  let img = host.querySelector(':scope > img.arm-gear-art');
  if (!img) {
    host.innerHTML = '';
    img = document.createElement('img');
    img.decoding = 'async';
    img.loading = 'lazy';
    img.className = 'arm-gear-art';
    host.append(img);
  }
  img.alt = desc.title || 'gear showcase';
  if (img.getAttribute('src') !== src) img.src = src;
  return true;
}

function drawRodActionBadge(ctx, desc, width, height) {
  const meta = desc && desc.meta ? desc.meta : {};
  const theme = resolveRodVisualProfile({ ...(meta.rodSpec || {}), actionId: meta.actionId });
  if (!theme) return;
  const boxW = Math.round(width * 0.24);
  const boxH = Math.round(height * 0.34);
  const x = width - boxW - 10;
  const y = 10;
  const r = 16;
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x, y + boxH);
  grad.addColorStop(0, 'rgba(10,18,28,0.82)');
  grad.addColorStop(1, 'rgba(20,36,52,0.62)');
  drawRoundedRect(ctx, x, y, boxW, boxH, r);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = theme.badgeColor || '#cde9ff';
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.globalAlpha = 1;
  const curve = rodCurvePreset(theme.badgeCurve);
  const px = (u) => x + u * boxW;
  const py = (v) => y + v * boxH;
  ctx.beginPath();
  ctx.moveTo(px(curve.s[0]), py(curve.s[1]));
  ctx.bezierCurveTo(px(curve.c1[0]), py(curve.c1[1]), px(curve.c2[0]), py(curve.c2[1]), px(curve.e[0]), py(curve.e[1]));
  ctx.strokeStyle = theme.badgeGlow || 'rgba(255,255,255,.92)';
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px(curve.s[0]), py(curve.s[1]));
  ctx.bezierCurveTo(px(curve.c1[0]), py(curve.c1[1]), px(curve.c2[0]), py(curve.c2[1]), px(curve.e[0]), py(curve.e[1]));
  ctx.strokeStyle = theme.badgeColor || '#dff4ff';
  ctx.lineWidth = 2.4;
  ctx.globalAlpha = 1;
  ctx.stroke();
  ctx.fillStyle = '#f6fbff';
  ctx.font = `700 ${Math.max(14, Math.round(boxH * 0.24))}px Inter, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(rodBadgeLabel(theme), x + boxW * 0.5, y + boxH - 12);
  ctx.restore();
}

function metalMat(color, opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    metalness: opts.metalness != null ? opts.metalness : 0.96,
    roughness: opts.roughness != null ? opts.roughness : 0.12,
    clearcoat: opts.clearcoat != null ? opts.clearcoat : 0.92,
    clearcoatRoughness: opts.clearcoatRoughness != null ? opts.clearcoatRoughness : 0.045,
    envMapIntensity: opts.envMapIntensity != null ? opts.envMapIntensity : 1.55,
    reflectivity: 1.0
  });
  if (opts.hookWire) {
    applyOptionalCustomStem(m, 'map', 'hook_forged_gold_platinum_wire_uv', {
      repeat: [1, 2], srgb: true,
      onApply: (mt) => { mt.color.setHex(0xffffff); }
    });
    m.normalMap = customNormalTex('hook_forged_flatbend_microbarb_normal_map', { repeat: [1, 3] });
    m.normalScale = new THREE.Vector2(0.42, 0.42);
  }
  return m;
}

function softPlasticMat(color) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.84, clearcoatRoughness: 0.14 });
}

function makeTreble(scale = 1, color = 0xb9c2ce) {
  const g = new THREE.Group();
  const wireMat = metalMat(color, { roughness: 0.12, metalness: 0.96, clearcoat: 0.7, hookWire: true });
  for (let i = 0; i < 3; i++) {
    const hk = hookMesh(0.55 * scale);
    hk.rotation.set(Math.PI / 2, i * (Math.PI * 2 / 3), 0);
    hk.traverse((node) => {
      if (node.isMesh) node.material = wireMat;
    });
    g.add(hk);
  }
  const ring = typeof splitRing === 'function' ? splitRing(0.055 * scale) : new THREE.Mesh(new THREE.TorusGeometry(0.04 * scale, 0.006 * scale, 8, 18), wireMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08 * scale;
  g.add(ring);
  const hackle = new THREE.Mesh(
    new THREE.ConeGeometry(0.028 * scale, 0.16 * scale, 7),
    new THREE.MeshPhysicalMaterial({ color: 0xc45a3a, roughness: 0.42, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
  );
  hackle.rotation.z = Math.PI;
  hackle.position.y = -0.12 * scale;
  g.add(hackle);
  return g;
}

function makeHookCurve({ wire = 0.032, shank = 0.72, gape = 0.42, bend = 0.32, pointLift = 0.18, color = 0xbec5ce } = {}) {
  const pts = [
    new THREE.Vector3(-shank * 0.52, shank * 0.48, 0),
    new THREE.Vector3(-shank * 0.50, shank * 0.16, 0),
    new THREE.Vector3(-shank * 0.46, shank * 0.02, 0),
    new THREE.Vector3(-gape * 0.38, -bend * 0.22, 0),
    new THREE.Vector3(-gape * 0.04, -bend * 0.46, 0),
    new THREE.Vector3(gape * 0.18, -bend * 0.40, 0),
    new THREE.Vector3(gape * 0.32, -bend * 0.10, 0),
    new THREE.Vector3(gape * 0.26, pointLift, 0)
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const mat = metalMat(color, { roughness: 0.12, metalness: 0.96, clearcoat: 0.6, hookWire: true });
  const hook = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, wire, 14, false), mat);
  hook.scale.set(1, 1, 0.52);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(wire * 2.2, wire * 0.42, 10, 28), mat);
  eye.position.set(-shank * 0.53, shank * 0.56, 0);
  const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(wire * 1.55, wire * 0.22, 8, 20), mat);
  eyeRing.position.copy(eye.position);
  eyeRing.position.y += wire * 0.12;
  const point = new THREE.Mesh(new THREE.ConeGeometry(wire * 0.92, wire * 5.2, 10), mat);
  point.rotation.z = -0.34;
  point.position.set(gape * 0.27, pointLift + wire * 1.35, 0);
  const barb = new THREE.Mesh(new THREE.ConeGeometry(wire * 0.48, wire * 2.1, 8), mat);
  barb.rotation.z = 2.45;
  barb.position.set(gape * 0.22, pointLift - wire * 0.6, 0);
  const g = new THREE.Group();
  g.add(hook, eye, eyeRing, point, barb);
  return g;
}

function makeOffsetPreview(scale = 1, color = 0x2d3138) {
  const g = new THREE.Group();
  const hook = makeHookCurve({ wire: 0.024 * scale, shank: 0.54, gape: 0.34, bend: 0.24, pointLift: 0.11, color });
  hook.rotation.z = -0.42;
  hook.position.set(0.06 * scale, -0.02 * scale, 0);
  const shankMat = metalMat(color, { roughness: 0.14, metalness: 0.96, clearcoat: 0.55, hookWire: true });
  const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, 0.26 * scale, 10), shankMat);
  rear.rotation.z = Math.PI / 2;
  rear.position.set(-0.15 * scale, 0.18 * scale, 0);
  const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.010 * scale, 0.010 * scale, 0.08 * scale, 10), shankMat);
  drop.position.set(-0.03 * scale, 0.15 * scale, 0);
  const front = new THREE.Mesh(new THREE.CylinderGeometry(0.010 * scale, 0.010 * scale, 0.16 * scale, 10), shankMat);
  front.rotation.z = Math.PI / 2;
  front.position.set(0.05 * scale, 0.11 * scale, 0);
  g.add(hook, rear, drop, front);
  return g;
}

function makeFlyHook(scale = 1, color = 0x7f5a34) {
  const g = new THREE.Group();
  const hook = makeHookCurve({ wire: 0.022 * scale, shank: 0.96, gape: 0.26, bend: 0.18, pointLift: 0.18, color });
  hook.rotation.z = -0.18;
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.010 * scale, 0.010 * scale, 0.28 * scale, 10),
    new THREE.MeshPhysicalMaterial({ color: 0x5d452b, roughness: 0.34, clearcoat: 0.44 })
  );
  neck.rotation.z = Math.PI / 2;
  neck.position.set(-0.15 * scale, 0.18 * scale, 0);
  g.add(hook, neck);
  return g;
}

function makeTreblePreview(scale = 1, color = 0xd7dfe7, heavy = false) {
  const g = new THREE.Group();
  const main = makeTreble(scale * (heavy ? 0.92 : 0.82), color);
  main.rotation.set(0.82, -0.34, 0.72);
  main.position.set(-0.05, 0.01, 0.02);
  g.add(main);
  if (heavy) {
    const tail = makeTreble(scale * 0.62, 0xbdc7d0);
    tail.position.set(0.30, -0.10, -0.04);
    tail.rotation.set(-0.18, 0.22, 0.24);
    g.add(tail);
  }
  return g;
}

function hookStyleFromMeta(meta = {}) {
  const tag = `${meta.mode || ''} ${meta.hookId || ''} ${meta.hookName || ''}`.toLowerCase();
  if (meta.mode === 'sea') return meta.sabiki ? 'sabiki' : 'circle';
  if (meta.mode === 'ice') return 'ice';
  if (meta.mode === 'lure') {
    if (meta.hookId === 'h1' || meta.hookId === 'offset' || tag.includes('offset') || tag.includes('widegap') || tag.includes('wide gap') || tag.includes('texas') || tag.includes('weedless')) {
      return 'offset';
    }
    return Number(meta.hookMax || 0) >= 12 || tag.includes('3/0') || tag.includes('#1') ? 'heavy-treble' : 'treble';
  }
  if (meta.mode === 'fly') return 'fly';
  if (tag.includes('sabiki') || tag.includes('串')) return 'sabiki';
  if (tag.includes('圆') || tag.includes('circle')) return 'circle';
  if (tag.includes('关东') || tag.includes('kanto')) return 'kanto';
  if (tag.includes('伊势尼') || tag.includes('iseni')) return 'iseni';
  return 'sode';
}

function buildHookObject(meta = {}, scale = 1) {
  const style = hookStyleFromMeta(meta);
  if (style === 'sabiki') {
    const g = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color: 0x4b7ba8, transparent: true, opacity: 0.78 });
    for (let i = 0; i < 6; i++) {
      const y = 0.46 - i * 0.18;
      const branch = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.02, y + 0.08, 0), new THREE.Vector3(0.16, y, 0.03)]);
      g.add(new THREE.Line(branch, lineMat));
      const hk = makeHookCurve({ wire: 0.018, shank: 0.26, gape: 0.18, bend: 0.18, pointLift: 0.08, color: 0xd7b654 });
      hk.rotation.z = -0.28;
      hk.position.set(0.2, y - 0.03, 0.03);
      const skin = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 10), new THREE.MeshPhysicalMaterial({ color: 0xf7bfd1, roughness: 0.54, clearcoat: 0.22 }));
      skin.rotation.z = -1.05;
      skin.position.set(0.11, y + 0.01, 0.04);
      g.add(hk, skin);
    }
    return g.scale.setScalar(scale), g;
  }
  if (style === 'circle') {
    const g = new THREE.Group();
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xcaf76f, emissive: 0x94d94e, emissiveIntensity: 0.36, roughness: 0.2, clearcoat: 0.8 }));
    bead.position.set(-0.14, 0.18, 0);
    const snell = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.32, 0.34, 0), new THREE.Vector3(-0.10, 0.22, 0), new THREE.Vector3(0.08, 0.12, 0)]);
    g.add(new THREE.Line(snell, new THREE.LineBasicMaterial({ color: 0xc03c32, linewidth: 2 })));
    const hook = circleHook(Math.max(0.74, scale * 0.88));
    hook.rotation.set(0.2, -0.62, 0.18);
    g.add(bead, hook);
    return g;
  }
  if (style === 'ice') {
    const g = new THREE.Group();
    const jig = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), new THREE.MeshPhysicalMaterial({ color: 0xf08b28, roughness: 0.16, metalness: 0.7, clearcoat: 0.86 }));
    jig.scale.set(0.88, 1.16, 0.88);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), new THREE.MeshPhysicalMaterial({ color: 0xff4a3e, roughness: 0.08, clearcoat: 1 }));
    dot.position.set(0.03, 0.03, 0.09);
    const hook = makeHookCurve({ wire: 0.022, shank: 0.18, gape: 0.13, bend: 0.12, pointLift: 0.06, color: 0x78838f });
    hook.rotation.z = -0.86;
    hook.position.set(0.03, -0.05, 0);
    g.add(jig, dot, hook);
    g.scale.setScalar(scale);
    return g;
  }
  if (style === 'treble' || style === 'heavy-treble') {
    const g = makeTreblePreview(scale, style === 'heavy-treble' ? 0xc3ccd4 : 0xdfe6ee, style === 'heavy-treble');
    return g;
  }
  if (style === 'offset') {
    return makeOffsetPreview(scale, 0x262b32);
  }
  if (style === 'fly') {
    const g = makeFlyHook(scale, 0x8f6a42);
    return g;
  }
  const params = style === 'iseni'
    ? { wire: 0.040, shank: 0.62, gape: 0.46, bend: 0.38, pointLift: 0.18, color: 0x23272d }
    : style === 'kanto'
      ? { wire: 0.032, shank: 0.76, gape: 0.34, bend: 0.24, pointLift: 0.24, color: 0x68707a }
      : { wire: 0.024, shank: 0.80, gape: 0.26, bend: 0.22, pointLift: 0.19, color: 0xd5c26f };
  const g = new THREE.Group();
  const palette = style === 'iseni'
    ? [0x23272d, 0x3a414c, 0xc9a24a]
    : style === 'kanto'
      ? [0x68707a, 0x8a939e, 0xd7c27a]
      : [0xd5c26f, 0xe8d9b0, 0xcfd6de];
  const spreads = [-0.40, 0, 0.40];
  for (let i = 0; i < 3; i++) {
    const hk = makeHookCurve({ ...params, color: palette[i] });
    hk.position.set(spreads[i], i === 1 ? 0.05 : -0.02, i === 1 ? 0.03 : -0.05);
    hk.rotation.y = spreads[i] * 0.72;
    hk.rotation.z = (i - 1) * 0.14;
    hk.rotation.x = i === 1 ? 0.08 : 0.02;
    g.add(hk);
  }
  g.scale.setScalar(scale);
  return g;
}

function makeMinnowPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.72, 12, 24), new THREE.MeshPhysicalMaterial({
    color: 0xa5d4ec, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04,
    iridescence: 0.75, iridescenceIOR: 1.5, iridescenceThicknessRange: [120, 480], metalness: 0.18
  }));
  body.rotation.z = Math.PI / 2;
  body.scale.set(1.0, 0.72, 0.72);
  applyOptionalCustomStem(body.material, 'map', 'lure_holofoil_scale_flash_uv', { repeat: [2, 1], srgb: true, onApply: (m) => { m.color.setHex(0xffffff); } });
  body.material.normalMap = customNormalTex('lure_holofoil_microfacet_normal_map', { repeat: [2, 1] });
  body.material.normalScale = new THREE.Vector2(0.34, 0.34);
  const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.68, 8, 16), new THREE.MeshPhysicalMaterial({
    color: 0x4b6986, roughness: 0.16, clearcoat: 1, iridescence: 0.45
  }));
  back.rotation.z = Math.PI / 2;
  back.scale.set(1.02, 0.34, 0.64);
  back.position.y = 0.08;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.016), new THREE.MeshPhysicalMaterial({
    color: 0xf4fbff, transparent: true, opacity: 0.62, roughness: 0.04, transmission: 0.52, thickness: 0.04, ior: 1.49
  }));
  lip.rotation.set(0.2, 0.34, 0.28);
  lip.position.set(0.42, -0.04, 0.02);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 4), new THREE.MeshPhysicalMaterial({ color: 0xe7f4fb, transparent: true, opacity: 0.66, roughness: 0.16, side: THREE.DoubleSide }));
  tail.rotation.z = -Math.PI / 2;
  tail.position.set(-0.48, 0, 0);
  for (const side of [-1, 1]) {
    const eye = typeof lureEye === 'function' ? lureEye(0.038, 0xf2a622) : new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), new THREE.MeshPhysicalMaterial({ color: 0xf2a622, metalness: 0.9, roughness: 0.1, clearcoat: 1 }));
    eye.rotation.x = side > 0 ? 0 : Math.PI;
    eye.position.set(0.28, 0.02, side * 0.12);
    g.add(eye);
  }
  const bellyTreble = makeTreble(0.46, 0xbcc7d2); bellyTreble.position.set(-0.04, -0.18, 0);
  const tailTreble = makeTreble(0.40, 0xbcc7d2); tailTreble.position.set(-0.34, -0.14, 0);
  g.add(body, back, lip, tail, bellyTreble, tailTreble);
  return g;
}

function makePopperPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.64, 10, 18), new THREE.MeshPhysicalMaterial({
    color: 0xe8eef2, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04,
    iridescence: 0.75, iridescenceIOR: 1.48, iridescenceThicknessRange: [100, 420]
  }));
  body.rotation.z = Math.PI / 2;
  applyOptionalCustomStem(body.material, 'map', 'lure_holofoil_scale_flash_uv', { repeat: [2, 1], srgb: true, onApply: (m) => { m.color.setHex(0xffffff); } });
  body.material.normalMap = customNormalTex('lure_holofoil_microfacet_normal_map', { repeat: [2, 1] });
  body.material.normalScale = new THREE.Vector2(0.34, 0.34);
  const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.60, 10, 18), new THREE.MeshPhysicalMaterial({
    color: 0xc8ee5a, roughness: 0.16, clearcoat: 0.92, clearcoatRoughness: 0.06
  }));
  back.rotation.z = Math.PI / 2;
  back.scale.set(1.02, 0.26, 0.62);
  back.position.y = 0.09;
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.15, 0.14, 26, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xe54432, roughness: 0.18, clearcoat: 0.84 }));
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0.37, 0, 0);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 4), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, roughness: 0.24 }));
  tail.rotation.z = -Math.PI / 2;
  tail.position.set(-0.42, 0.02, 0);
  const feather = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.48 }));
  feather.rotation.z = -Math.PI / 2;
  feather.position.set(-0.52, -0.03, 0);
  const bellyTreble = makeTreble(0.5, 0xc8d1d8); bellyTreble.position.set(-0.02, -0.22, 0);
  const tailTreble = makeTreble(0.42, 0xc8d1d8); tailTreble.position.set(-0.31, -0.17, 0);
  g.add(body, back, mouth, tail, feather, bellyTreble, tailTreble);
  return g;
}

function makeSpinnerPreview() {
  const g = new THREE.Group();
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.38, -0.18, 0),
    new THREE.Vector3(-0.12, 0.18, 0),
    new THREE.Vector3(0.14, 0.38, 0),
    new THREE.Vector3(0.42, 0.14, 0)
  ]), 48, 0.016, 8, false), metalMat(0xcfd6df, { roughness: 0.18 }));
  const blade = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 14), metalMat(0xf4d16e, { roughness: 0.14 }));
  blade.scale.set(0.62, 1.24, 0.20);
  blade.rotation.z = 0.44;
  blade.position.set(0.10, 0.32, 0);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.10, 16, 12), metalMat(0xc57a52, { roughness: 0.24 }));
  body.position.set(-0.12, -0.02, 0);
  const skirtMat = new THREE.MeshPhysicalMaterial({ color: 0xa2d77a, roughness: 0.64, clearcoat: 0.16, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.22), skirtMat);
    strip.position.set(-0.30, -0.18, 0);
    strip.rotation.set(0, i * 0.62, 0.2);
    g.add(strip);
  }
  const hook = makeHookCurve({ wire: 0.026, shank: 0.30, gape: 0.22, bend: 0.20, pointLift: 0.09, color: 0x525a63 });
  hook.rotation.z = -1.0;
  hook.position.set(-0.28, -0.24, 0);
  g.add(wire, blade, body, hook);
  return g;
}

function makeSpoonPreview() {
  const g = new THREE.Group();
  const spoon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 18), metalMat(0xd7a85a, { roughness: 0.14 }));
  spoon.scale.set(1.26, 0.22, 0.62);
  spoon.rotation.set(0.26, -0.22, 0.58);
  const tailTreble = makeTreble(0.48, 0xbcc7d3);
  tailTreble.position.set(-0.29, -0.18, 0);
  g.add(spoon, tailTreble);
  return g;
}

function makeVibPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.08), new THREE.MeshPhysicalMaterial({ color: 0xa9bbc8, roughness: 0.18, metalness: 0.62, clearcoat: 0.92 }));
  body.geometry.translate(0.02, 0, 0);
  body.rotation.z = -0.12;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.09), new THREE.MeshPhysicalMaterial({ color: 0x4f5d6e, roughness: 0.18, clearcoat: 0.82 }));
  back.position.y = 0.11;
  back.rotation.z = -0.12;
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 8, 18), metalMat(0xcad3dc, { roughness: 0.16 }));
  eye.position.set(0.08, 0.18, 0);
  const bellyTreble = makeTreble(0.42, 0xc0cad3); bellyTreble.position.set(-0.02, -0.22, 0);
  const tailTreble = makeTreble(0.38, 0xc0cad3); tailTreble.position.set(-0.26, -0.18, 0);
  g.add(body, back, eye, bellyTreble, tailTreble);
  return g;
}

function makeSoftbaitPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.58, 6, 12), softPlasticMat(0x7d7a4f));
  body.rotation.z = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.008, 6, 18), new THREE.MeshPhysicalMaterial({ color: 0xd9cf70, roughness: 0.42, clearcoat: 0.2 }));
    rib.rotation.y = Math.PI / 2;
    rib.position.x = -0.16 + i * 0.08;
    g.add(rib);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 12), softPlasticMat(0xc9bb6a));
  tail.scale.set(0.56, 0.18, 1.0);
  tail.position.set(-0.42, 0, 0);
  const hook = makeHookCurve({ wire: 0.024, shank: 0.44, gape: 0.26, bend: 0.22, pointLift: 0.10, color: 0x3d4046 });
  hook.rotation.z = -0.4;
  hook.position.set(0.06, -0.04, 0);
  const bullet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.18, 18), metalMat(0x4a4b50, { roughness: 0.18 }));
  bullet.rotation.z = Math.PI / 2;
  bullet.position.set(0.34, 0.05, 0);
  g.add(body, tail, hook, bullet);
  return g;
}

function makeJigPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.10), metalMat(0xd7e3ef, { roughness: 0.12 }));
  body.rotation.set(0.16, 0.18, -0.32);
  const stripeMat = new THREE.MeshPhysicalMaterial({ color: 0xfff48a, emissive: 0xd8d05a, emissiveIntensity: 0.16, roughness: 0.2, clearcoat: 0.7 });
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.23, 0.104), stripeMat);
    stripe.position.set(-0.22 + i * 0.15, 0, 0.004);
    stripe.rotation.copy(body.rotation);
    g.add(stripe);
  }
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 16), metalMat(0xc9b468, { roughness: 0.18 }));
  cord.position.set(0.28, 0.12, 0);
  const doubleHook = makeTreble(0.30, 0xc1cad3);
  doubleHook.position.set(0.37, 0.02, 0);
  g.add(body, cord, doubleHook);
  return g;
}

function makePencilPreview() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.84, 8, 18), new THREE.MeshPhysicalMaterial({ color: 0xc7d7e3, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 }));
  body.rotation.z = Math.PI / 2;
  body.scale.set(1.1, 0.6, 0.6);
  applyOptionalCustomStem(body.material, 'map', 'lure_holofoil_scale_flash_uv', { repeat: [2, 1], srgb: true, onApply: (m) => { m.color.setHex(0xffffff); } });
  body.material.normalMap = customNormalTex('lure_holofoil_microfacet_normal_map', { repeat: [2, 1] });
  body.material.normalScale = new THREE.Vector2(0.30, 0.30);
  const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.80, 8, 18), new THREE.MeshPhysicalMaterial({ color: 0x6485a6, roughness: 0.24, clearcoat: 0.86 }));
  back.rotation.z = Math.PI / 2;
  back.scale.set(1.12, 0.22, 0.64);
  back.position.y = 0.07;
  const bellyTreble = makeTreble(0.44, 0xc1cbd4); bellyTreble.position.set(-0.06, -0.16, 0);
  const tailTreble = makeTreble(0.40, 0xc1cbd4); tailTreble.position.set(-0.34, -0.12, 0);
  g.add(body, back, bellyTreble, tailTreble);
  return g;
}

function buildLureObject(lureId = 'minnow') {
  switch (lureId) {
    case 'minnow': return makeMinnowPreview();
    case 'popper':
    case 'sea-popper': return makePopperPreview();
    case 'spinner': return makeSpinnerPreview();
    case 'spoon': return makeSpoonPreview();
    case 'vib': return makeVibPreview();
    case 'softbait': return makeSoftbaitPreview();
    case 'jig': return makeJigPreview();
    case 'pencil': return makePencilPreview();
    default: {
      const lr = createLure(lureId || 'minnow');
      return lr && lr.group ? lr.group : lr;
    }
  }
}

function buildLineSpoolDisplay(meta = {}) {
  const kg = meta.lineStrength || 10;
  const g = new THREE.Group();
  let flangeColor = 0xb9c8d6;
  let lineColor = lineColorForStrength(kg);
  let width = 0.44;
  let radius = 0.34;
  let arbor = 0.12;
  let sidePorts = 10;
  let leaderStyle = 'none';
  if (kg <= 4) {
    flangeColor = 0xcfe8f6;
    lineColor = 0xbfe9ff;
    width = 0.34;
    radius = 0.28;
    arbor = 0.10;
  } else if (kg <= 10) {
    flangeColor = 0xc8b38a;
    lineColor = kg <= 6 ? 0xd7b15b : 0x66c78e;
    width = 0.38;
    radius = 0.30;
    arbor = 0.105;
  } else if (kg <= 25) {
    flangeColor = 0x3c4651;
    lineColor = 0xe7f26d;
    width = 0.44;
    radius = 0.34;
    arbor = 0.11;
    sidePorts = 14;
    leaderStyle = 'pe';
  } else {
    flangeColor = 0x174d7b;
    lineColor = 0xdca448;
    width = 0.52;
    radius = 0.39;
    arbor = 0.13;
    sidePorts = 16;
    leaderStyle = 'offshore';
  }
  const flangeMat = metalMat(flangeColor, { roughness: 0.18 });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(arbor, arbor, width, 28), flangeMat);
  core.rotation.z = Math.PI / 2;
  const sideGeo = new THREE.CylinderGeometry(radius, radius * 0.94, 0.028, 28);
  for (const x of [-width * 0.5, width * 0.5]) {
    const side = new THREE.Mesh(sideGeo, flangeMat);
    side.rotation.z = Math.PI / 2;
    side.position.x = x;
    g.add(side);
  }
  const wrapMat = new THREE.MeshPhysicalMaterial({
    color: lineColor,
    roughness: kg > 10 ? 0.42 : 0.16,
    clearcoat: kg > 10 ? 0.22 : 0.82,
    metalness: kg > 10 ? 0.08 : 0.02
  });
  if (kg > 10) {
    applyOptionalCustomStem(wrapMat, 'map', 'line_braided_spool_micro_weave_uv', { repeat: [8, 2], srgb: true });
    wrapMat.normalMap = customNormalTex('line_braided_spool_micro_normal_map', { repeat: [8, 2] });
    wrapMat.normalScale = new THREE.Vector2(0.55, 0.55);
  } else {
    applyOptionalCustomStem(wrapMat, 'roughnessMap', 'line_fluorocarbon_wet_waterbead_roughness', { repeat: [6, 2], srgb: false });
    wrapMat.normalMap = customNormalTex('line_fluorocarbon_waterbead_meniscus_normal_map', { repeat: [6, 2] });
    wrapMat.normalScale = new THREE.Vector2(0.32, 0.32);
  }
  const wraps = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, width * 0.86, 48), wrapMat);
  wraps.rotation.z = Math.PI / 2;
  g.add(core, wraps);
  const helixPts = [];
  const helixTurns = 14;
  for (let i = 0; i <= helixTurns * 12; i++) {
    const t = i / (helixTurns * 12);
    const a = t * helixTurns * Math.PI * 2;
    helixPts.push(new THREE.Vector3((t - 0.5) * width * 0.82, Math.cos(a) * radius * 0.935, Math.sin(a) * radius * 0.935));
  }
  const helix = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 96, kg > 10 ? 0.011 : 0.007, 8, false),
    wrapMat
  );
  g.add(helix);
  const rimMat = metalMat(0xe8d9a0, { roughness: 0.1, metalness: 0.96 });
  for (const x of [-width * 0.5, width * 0.5]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.98, 0.008, 8, 40), rimMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = x;
    g.add(rim);
  }
  const clip = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 16, Math.PI * 1.2), rimMat);
  clip.rotation.z = 1.2;
  clip.position.set(width * 0.42, radius * 0.82, 0.02);
  g.add(clip);
  if (kg > 10) {
    const peBands = kg > 25
      ? [0xd8902f, 0xc74e35, 0xd8902f]
      : [0xe8f06f, 0x5bc5ff, 0xff7c6a, 0xffffff, 0x69d36d];
    peBands.forEach((col, i) => {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.925, radius * 0.925, width * 0.10, 24), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.52, clearcoat: 0.08 }));
      band.rotation.z = Math.PI / 2;
      band.position.x = -width * 0.24 + i * (width * 0.12);
      g.add(band);
    });
  }
  for (let i = 0; i < sidePorts; i++) {
    const a = (i / sidePorts) * Math.PI * 2;
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 10), new THREE.MeshStandardMaterial({ color: 0x11161c, roughness: 0.84 }));
    port.rotation.z = Math.PI / 2;
    port.position.set(0, Math.cos(a) * radius * 0.74, Math.sin(a) * radius * 0.74);
    g.add(port);
  }
  if (leaderStyle !== 'none') {
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 27) * Math.PI * 1.8;
      pts.push(new THREE.Vector3(0.18 + i * 0.015, Math.cos(a) * 0.04, Math.sin(a) * 0.04));
    }
    const leader = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, leaderStyle === 'offshore' ? 0.014 : 0.009, 8, false), new THREE.MeshPhysicalMaterial({ color: leaderStyle === 'offshore' ? 0xc1c7d0 : 0xdde8f0, roughness: 0.28, metalness: leaderStyle === 'offshore' ? 0.12 : 0.02, clearcoat: 0.5 }));
    leader.position.set(width * 0.4, 0.1, 0);
    g.add(leader);
    if (leaderStyle === 'pe') {
      const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 6, 16), metalMat(0xcbd1d9, { roughness: 0.18 }));
      swivel.position.set(width * 0.62, 0.13, 0);
      g.add(swivel);
    } else {
      const bite = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.16, 12), metalMat(0x7f8e9b, { roughness: 0.18 }));
      bite.rotation.z = 0.34;
      bite.position.set(width * 0.58, 0.10, 0);
      g.add(bite);
    }
  }
  return g;
}

function buildLiveBaitObject(meta = {}) {
  const live = meta.liveLook ? buildFish(meta.liveLook, { detail: 0.72 }) : makeBaitObject(meta.baitId);
  const liveObj = live && live.group ? live.group : live;
  const g = new THREE.Group();
  if (liveObj) {
    liveObj.rotation.y = 0.64;
    liveObj.scale.setScalar(0.58);
    g.add(liveObj);
  }
  return g;
}

function makeLandingAutoRack() {
  const g = new THREE.Group();
  const shaftMat = new THREE.MeshPhysicalMaterial({ color: 0x1d2329, roughness: 0.28, clearcoat: 0.92, clearcoatRoughness: 0.06 });
  applyOptionalCustomStem(shaftMat, 'map', 'rod_finish_sapphire_cobalt_weave', { repeat: [1.2, 5], srgb: true, onApply: (m) => { m.color.setHex(0xffffff); } });
  const arc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, -0.18, 0.02),
    new THREE.Vector3(-0.18, 0.18, 0.05),
    new THREE.Vector3(0.18, 0.34, 0.02),
    new THREE.Vector3(0.54, 0.26, -0.02)
  ]);
  const blank = new THREE.Mesh(new THREE.TubeGeometry(arc, 72, 0.022, 10, false), shaftMat);
  const linePts = [new THREE.Vector3(0.48, 0.28, 0), new THREE.Vector3(0.58, 0.12, 0.02), new THREE.Vector3(0.66, -0.04, 0.01)];
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(linePts), 42, 0.0042, 6, false),
    new THREE.MeshPhysicalMaterial({ color: 0xdde8f0, roughness: 0.18, transmission: 0.38, transparent: true, opacity: 0.88 })
  );
  const hook = makeHookCurve({ wire: 0.020, shank: 0.22, gape: 0.14, bend: 0.12, pointLift: 0.06, color: 0xc9d1da });
  hook.rotation.set(0.08, -0.42, -0.28);
  hook.position.set(0.69, -0.09, 0.0);
  const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 18), metalMat(0xcfd6df, { roughness: 0.16 }));
  swivel.rotation.y = Math.PI / 2;
  swivel.position.set(0.60, 0.06, 0.01);
  const droplets = new THREE.Group();
  for (const [x, y, z, s] of [[0.56, 0.04, 0.02, 0.018], [0.62, -0.01, -0.01, 0.014], [0.64, 0.02, 0.04, 0.012]]) {
    const drop = new THREE.Mesh(
      new THREE.SphereGeometry(s, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, transmission: 0.88, roughness: 0.04, clearcoat: 1.0 })
    );
    drop.position.set(x, y, z);
    droplets.add(drop);
  }
  g.add(blank, line, hook, swivel, droplets);
  return g;
}

function createCycloramaTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 160;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const lin = ctx.createLinearGradient(0, 0, 0, cv.height);
  lin.addColorStop(0.0, '#eef2f6');
  lin.addColorStop(0.52, '#e6ecf2');
  lin.addColorStop(1.0, '#dfe6ee');
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, cv.width, cv.height);
  const rad = ctx.createRadialGradient(cv.width * 0.5, cv.height * 0.42, 12, cv.width * 0.5, cv.height * 0.46, cv.width * 0.62);
  rad.addColorStop(0.0, 'rgba(255, 255, 255, 0.34)');
  rad.addColorStop(0.68, 'rgba(235, 240, 245, 0.06)');
  rad.addColorStop(1.0, 'rgba(212, 220, 230, 0.14)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, cv.width, cv.height);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftShadowTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(24, 42, 62, 0.21)');
  grad.addColorStop(0.40, 'rgba(34, 54, 76, 0.10)');
  grad.addColorStop(0.74, 'rgba(46, 68, 92, 0.03)');
  grad.addColorStop(1.0, 'rgba(46, 68, 92, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEnvironmentMap(renderer) {
  const envScene = new THREE.Scene();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(8, 48, 28),
    new THREE.MeshBasicMaterial({ color: 0x1a1e24, side: THREE.BackSide })
  );
  envScene.add(shell);

  const slateBand = new THREE.Mesh(
    new THREE.CylinderGeometry(7.4, 7.4, 3.6, 48, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x2a3038, side: THREE.BackSide })
  );
  slateBand.position.y = 0.15;
  envScene.add(slateBand);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.6, 72),
    new THREE.MeshBasicMaterial({ color: 0xdfe6ee })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.12;
  envScene.add(floor);

  const overheadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.15),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  overheadStrip.position.set(0.05, 3.05, 0.12);
  overheadStrip.rotation.x = Math.PI / 2;
  envScene.add(overheadStrip);

  const keyBar = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 3.6),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  keyBar.position.set(2.55, 1.05, 2.35);
  keyBar.rotation.y = -0.55;
  envScene.add(keyBar);

  const champagneRim = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 3.2),
    new THREE.MeshBasicMaterial({ color: 0xffe3b0 })
  );
  champagneRim.position.set(-2.72, 0.92, -1.85);
  champagneRim.rotation.y = 2.45;
  envScene.add(champagneRim);

  const keySoftbox = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xfff8ee })
  );
  keySoftbox.position.set(0.22, 1.55, 3.15);
  envScene.add(keySoftbox);

  const warmKick = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.8),
    new THREE.MeshBasicMaterial({ color: 0xf3c98a })
  );
  warmKick.position.set(2.55, 0.62, -1.05);
  warmKick.rotation.y = -1.05;
  envScene.add(warmKick);

  const coolFill = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 2.0),
    new THREE.MeshBasicMaterial({ color: 0x7eb0d8 })
  );
  coolFill.position.set(-2.65, 0.22, -0.72);
  coolFill.rotation.y = 1.02;
  envScene.add(coolFill);

  const negFillL = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 3.4),
    new THREE.MeshBasicMaterial({ color: 0x14181e })
  );
  negFillL.position.set(-3.35, 0.4, 0.55);
  negFillL.rotation.y = 1.35;
  envScene.add(negFillL);

  const negFillR = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 3.1),
    new THREE.MeshBasicMaterial({ color: 0x171b22 })
  );
  negFillR.position.set(3.42, 0.28, 0.22);
  negFillR.rotation.y = -1.32;
  envScene.add(negFillR);

  envScene.add(new THREE.HemisphereLight(0xfff7ee, 0x3a4450, 0.85));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0.018).texture;
  pmrem.dispose();
  return env;
}

function createBackdrop(scene) {
  const cycTex = createCycloramaTexture();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 64),
    new THREE.MeshPhysicalMaterial({
      map: cycTex,
      color: 0xeef2f6,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.35
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.545;
  scene.add(ground);

  const shadowTex = createSoftShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.538;
  scene.add(shadow);
  return { shadow, ground };
}

function makeLights(scene) {
  const hemi = new THREE.HemisphereLight(0xfff6ea, 0x6a7684, 0.72);
  scene.add(hemi);

  const key = new THREE.SpotLight(0xfff8ed, 6.2, 0, 0.55, 0.32, 1.05);
  key.position.set(2.35, 2.85, 2.95);
  key.target.position.set(0.04, 0.02, 0.0);
  scene.add(key, key.target);

  const skyRim = new THREE.SpotLight(0xffd9a0, 4.15, 0, 0.48, 0.28, 1.05);
  skyRim.position.set(-2.55, 1.85, -2.35);
  skyRim.target.position.set(0.08, 0.04, 0.0);
  scene.add(skyRim, skyRim.target);

  const fill = new THREE.PointLight(0xc8e4ff, 1.45, 9.5, 1.85);
  fill.position.set(-1.55, 0.42, 2.25);
  scene.add(fill);

  const warmAccent = new THREE.PointLight(0xffd7a0, 1.85, 7.2, 1.7);
  warmAccent.position.set(1.38, 0.12, 1.42);
  scene.add(warmAccent);

  const bounce = new THREE.PointLight(0xeef3f8, 0.72, 6.2, 2.0);
  bounce.position.set(0, -0.92, 1.15);
  scene.add(bounce);
}

function tunePreviewMaterials(root, renderer) {
  const maxAnisotropy = Math.max(8, (renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy && renderer.capabilities.getMaxAnisotropy()) || 8);
  root.traverse((node) => {
    const mats = node && node.material
      ? (Array.isArray(node.material) ? node.material : [node.material])
      : [];
    mats.forEach((mat) => {
      if (!mat) return;
      if (typeof mat.envMapIntensity === 'number') {
        const metalish = (mat.metalness || 0) > 0.45 || (mat.clearcoat || 0) > 0.6;
        mat.envMapIntensity = Math.max(mat.envMapIntensity, metalish ? 1.62 : 1.28);
      }
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'alphaMap', 'emissiveMap']) {
        const tex = mat[key];
        if (tex && typeof tex.anisotropy === 'number' && tex.anisotropy < maxAnisotropy) {
          tex.anisotropy = maxAnisotropy;
          tex.needsUpdate = true;
        }
      }
      mat.needsUpdate = true;
    });
  });
}

function disposePreviewObject(root) {
  root.traverse((node) => {
    if (node.geometry && typeof node.geometry.dispose === 'function') node.geometry.dispose();
    if (!node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    mats.forEach((mat) => {
      if (mat && typeof mat.dispose === 'function') mat.dispose();
    });
  });
}

function updateBackdrop(backdrop, desc, built, normalized) {
  if (!backdrop || !backdrop.shadow || !normalized) return;
  const frame = normalized.frameSize || normalized.fullSize || FRAME.set(1, 1, 1);
  const footprint = Math.max(0.68, Math.min(1.88, Math.max(frame.x, frame.z * 1.12)));
  const stretch = desc.family === 'rod' || desc.family === 'landing' ? 1.24 : 1;
  const shadowW = THREE.MathUtils.clamp(footprint * stretch, 0.84, 2.15);
  const shadowH = shadowW * (desc.family === 'rod' ? 0.38 : 0.56);
  backdrop.shadow.scale.set(shadowW, shadowH, 1);
  if (backdrop.ground) backdrop.ground.scale.set(Math.max(1.15, shadowW * 0.92), Math.max(1.15, shadowW * 0.92), 1);
}

function addSoftLine(group, from, to, color = 0x5280ac, opacity = 0.78) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  group.add(line);
}

function makeCornKernel(col = 0xf7d45f) {
  const mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.28, clearcoat: 0.58 });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), mat);
  mesh.scale.set(1.1, 0.84, 0.78);
  return mesh;
}

function makeWormGroup(count = 3, color = 0xb05b49, glow = 0xd88b74) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.54,
    clearcoat: 0.65,
    emissive: glow,
    emissiveIntensity: 0.06
  });
  for (let i = 0; i < count; i++) {
    const pts = [
      new THREE.Vector3(-0.34, 0.02 * i, -0.07 + i * 0.06),
      new THREE.Vector3(-0.08, 0.12 + i * 0.015, 0.08),
      new THREE.Vector3(0.16, -0.03 + i * 0.02, -0.05),
      new THREE.Vector3(0.34, 0.04 - i * 0.02, 0.1)
    ];
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.038, 7, false), mat);
    mesh.rotation.y = i * 0.55 - 0.35;
    mesh.position.y = (i - 1) * 0.06;
    g.add(mesh);
  }
  return g;
}

function makeDoughBall() {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xe6c39a, roughness: 0.86, clearcoat: 0.18 });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), mat);
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.92 + (((i * 7) % 5) * 0.03);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * (0.96 + (i % 3) * 0.03), pos.getZ(i) * (0.94 + (i % 4) * 0.02));
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  return mesh;
}

function makeBloodworms() {
  const g = new THREE.Group();
  const worm = makeWormGroup(5, 0xb6202c, 0xff7582);
  worm.scale.setScalar(0.65);
  g.add(worm);
  return g;
}

function makeSimpleFishBody(colorA = 0xa9d0ef, colorB = 0xffffff) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorA,
    roughness: 0.34,
    clearcoat: 0.82,
    clearcoatRoughness: 0.12,
    iridescence: 0.38
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 26, 18), bodyMat);
  body.scale.set(1.7, 0.88, 0.64);
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.29, 22, 16), new THREE.MeshPhysicalMaterial({ color: colorB, roughness: 0.24, clearcoat: 0.82 }));
  belly.scale.set(1.4, 0.46, 0.54);
  belly.position.set(0.03, -0.12, 0);
  g.add(belly);
  const finMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf4fd, transparent: true, opacity: 0.62, roughness: 0.2, side: THREE.DoubleSide });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 3), finMat);
  tail.rotation.z = Math.PI / 2;
  tail.rotation.y = Math.PI / 2;
  tail.position.set(-0.77, 0, 0);
  g.add(tail);
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 3), finMat);
  dorsal.position.set(-0.05, 0.22, 0);
  dorsal.rotation.z = Math.PI;
  g.add(dorsal);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: 0.08, clearcoat: 1 }));
  for (const side of [-1, 1]) {
    const e = eye.clone();
    e.position.set(0.46, 0.04, side * 0.15);
    g.add(e);
  }
  return g;
}

function makeBucketWithContents(kind = 'live') {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.38, 0.58, 28, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xdfe9f0, transparent: true, opacity: 0.9, roughness: 0.22, transmission: 0.18, thickness: 0.18, clearcoat: 0.85 })
  );
  g.add(shell);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.028, 8, 30), new THREE.MeshPhysicalMaterial({ color: 0x9bb0c6, roughness: 0.2, metalness: 0.42 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.3;
  g.add(rim);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.31, 0.18, 28), new THREE.MeshPhysicalMaterial({ color: 0x86d7ff, transparent: true, opacity: 0.46, roughness: 0.08, transmission: 0.48 }));
  water.position.y = 0.15;
  g.add(water);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 24, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8598aa, metalness: 0.68, roughness: 0.24 }));
  handle.rotation.z = Math.PI;
  handle.position.y = 0.29;
  g.add(handle);

  if (kind === 'live') {
    const fish = makeSimpleFishBody(0xc8d9e7, 0xfbfbff);
    fish.scale.setScalar(0.36);
    fish.rotation.y = 0.55;
    fish.position.set(-0.04, 0.12, 0.04);
    g.add(fish);
    const fish2 = makeSimpleFishBody(0xb8d89f, 0xf7fff1);
    fish2.scale.setScalar(0.28);
    fish2.rotation.y = -0.78;
    fish2.position.set(0.08, 0.08, -0.07);
    g.add(fish2);
  }
  return g;
}

function makePrawn() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffb488, roughness: 0.38, clearcoat: 0.62 });
  const segs = [];
  for (let i = 0; i < 7; i++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.12 - i * 0.01, 14, 10), mat);
    seg.scale.set(1.25, 0.78, 0.72);
    seg.position.set(i * 0.09 - 0.2, Math.sin(i * 0.42) * 0.08, 0);
    seg.rotation.z = -0.16 + i * 0.1;
    segs.push(seg);
    g.add(seg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.2, 5), new THREE.MeshPhysicalMaterial({ color: 0xffcaa5, roughness: 0.28, clearcoat: 0.6 }));
  tail.rotation.z = Math.PI / 2;
  tail.position.set(0.43, -0.05, 0);
  g.add(tail);
  addSoftLine(g, new THREE.Vector3(-0.28, 0.08, 0.04), new THREE.Vector3(-0.5, 0.28, 0.06), 0xfbe7da, 0.68);
  addSoftLine(g, new THREE.Vector3(-0.28, 0.05, -0.04), new THREE.Vector3(-0.52, 0.22, -0.08), 0xfbe7da, 0.68);
  return g;
}

function makeCrab() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), new THREE.MeshPhysicalMaterial({ color: 0xa55e43, roughness: 0.54, clearcoat: 0.42 }));
  shell.scale.set(1.3, 0.6, 1);
  g.add(shell);
  for (const side of [-1, 1]) {
    const clawArm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.28, 8), new THREE.MeshStandardMaterial({ color: 0xb96d4b, roughness: 0.7 }));
    clawArm.rotation.z = side * 0.92;
    clawArm.position.set(side * 0.28, 0.03, 0.08);
    g.add(clawArm);
    const claw = new THREE.Mesh(new THREE.TorusKnotGeometry(0.09, 0.024, 28, 5, 2, 3), new THREE.MeshPhysicalMaterial({ color: 0xd48761, roughness: 0.36, clearcoat: 0.42 }));
    claw.scale.set(0.82, 0.62, 0.28);
    claw.rotation.set(0.24, 0, side * 0.22);
    claw.position.set(side * 0.46, 0.11, 0.12);
    g.add(claw);
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.34, 5), new THREE.MeshStandardMaterial({ color: 0xb77759, roughness: 0.7 }));
      leg.rotation.z = side * (1.0 + i * 0.18);
      leg.position.set(side * (0.08 + i * 0.08), -0.02, -0.16 + i * 0.1);
      g.add(leg);
    }
  }
  return g;
}

function makeSquid() {
  const g = new THREE.Group();
  const mantle = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 20), new THREE.MeshPhysicalMaterial({
    color: 0xf3d8c9,
    roughness: 0.14,
    clearcoat: 1,
    transmission: 0.2,
    thickness: 0.14
  }));
  mantle.rotation.x = Math.PI / 2;
  g.add(mantle);
  for (let i = 0; i < 8; i++) {
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.004, 0.45, 5), new THREE.MeshStandardMaterial({ color: 0xf7e5db, roughness: 0.48 }));
    tent.rotation.x = Math.PI / 2 + 0.4;
    tent.rotation.z = (i / 8) * Math.PI * 2;
    tent.position.set(Math.cos((i / 8) * Math.PI * 2) * 0.08, -0.05, Math.sin((i / 8) * Math.PI * 2) * 0.06);
    g.add(tent);
  }
  const fin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), new THREE.MeshPhysicalMaterial({ color: 0xf9d7cb, transparent: true, opacity: 0.64, roughness: 0.18 }));
  for (const side of [-1, 1]) {
    const f = fin.clone();
    f.scale.set(1.5, 0.3, 0.9);
    f.position.set(side * 0.14, 0.08, -0.08);
    f.rotation.z = side * 0.55;
    g.add(f);
  }
  return g;
}

function makeScallop() {
  const shellMat = new THREE.MeshPhysicalMaterial({ color: 0xf4d3b4, roughness: 0.82, clearcoat: 0.22 });
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
  top.scale.set(1.1, 0.55, 1);
  const bottom = top.clone();
  bottom.rotation.x = Math.PI;
  bottom.position.y = -0.02;
  const g = new THREE.Group();
  g.add(top, bottom);
  return g;
}

function makeStudioBaitDish(kind = 'celadon') {
  const g = new THREE.Group();
  const isIce = kind === 'ice';
  const bowlMat = new THREE.MeshPhysicalMaterial({
    color: isIce ? 0xe8f2f8 : 0x8fbfa8,
    roughness: isIce ? 0.08 : 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    metalness: isIce ? 0.04 : 0.08,
    envMapIntensity: 1.2
  });
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.46), bowlMat);
  bowl.scale.set(1.18, 0.38, 1.18);
  bowl.position.y = -0.12;
  g.add(bowl);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.05, 20), bowlMat);
  foot.position.y = -0.26;
  g.add(foot);
  const bedMat = new THREE.MeshPhysicalMaterial({
    color: isIce ? 0xf4fbff : 0xd7c4a2,
    roughness: isIce ? 0.10 : 0.48,
    clearcoat: isIce ? 1 : 0.35,
    transparent: isIce,
    opacity: isIce ? 0.86 : 1,
    transmission: isIce ? 0.22 : 0,
    thickness: isIce ? 0.08 : 0
  });
  applyOptionalCustomStem(bedMat, 'map', isIce ? 'cook_ice_crushed_shaved_crystal_bed_uv' : 'cook_endgrain_butcher_block_wet', {
    repeat: [1, 1], srgb: true
  });
  if (isIce) {
    bedMat.normalMap = customNormalTex('cook_ice_crushed_crystal_normal_map', { repeat: [1, 1] });
    bedMat.normalScale = new THREE.Vector2(0.45, 0.45);
  }
  const bed = new THREE.Mesh(new THREE.CircleGeometry(0.34, 28), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.position.y = -0.02;
  g.add(bed);
  return g;
}

function presentOnStudioDish(content, kind = 'celadon') {
  const g = new THREE.Group();
  g.add(makeStudioBaitDish(kind));
  if (content) {
    content.position.y += 0.08;
    content.scale.multiplyScalar(0.82);
    g.add(content);
  }
  return g;
}

function makeBaitObject(baitId) {
  if (baitId === 'bucket') return makeBucketWithContents('live');
  let content = null;
  let dish = 'celadon';
  if (baitId === 'worm') content = makeWormGroup(3);
  else if (baitId === 'red') content = makeBloodworms();
  else if (baitId === 'dough') content = makeDoughBall();
  else if (baitId === 'corn') {
    content = new THREE.Group();
    for (const [x, y, z] of [[-0.12, 0.03, 0], [0.12, -0.03, 0.04], [0.02, 0.12, -0.04]]) {
      const k = makeCornKernel();
      k.position.set(x, y, z);
      k.rotation.set(y * 2.6, x * 1.8, z * 4.2);
      content.add(k);
    }
  } else if (baitId === 'prawn') { content = makePrawn(); dish = 'ice'; }
  else if (baitId === 'crab') { content = makeCrab(); dish = 'ice'; }
  else if (baitId === 'squid') { content = makeSquid(); dish = 'ice'; }
  else if (baitId === 'scallop') { content = makeScallop(); dish = 'ice'; }
  else content = makeSimpleFishBody(0xc5d5e4, 0xfcfdff);
  return presentOnStudioDish(content, dish);
}

function addFloatRig(skinId, hookScale = 0.78, hookMeta = {}) {
  const g = new THREE.Group();
  const fl = createFloat(skinId);
  const flObj = fl && fl.group ? fl.group : fl;
  if (flObj) {
    flObj.rotation.z = 0.12;
    flObj.rotation.y = -0.5;
    flObj.position.set(0, 0.06, 0);
    g.add(flObj);
  }
  addSoftLine(g, new THREE.Vector3(0, 0.84, 0), new THREE.Vector3(0, 0.18, 0), 0x4c7aa6, 0.78);
  addSoftLine(g, new THREE.Vector3(0, -0.16, 0), new THREE.Vector3(0, -0.54, 0), 0x5886b2, 0.74);
  const hk = buildHookObject(hookMeta, hookScale);
  hk.rotation.x = Math.PI / 2;
  hk.position.set(0.04, -0.58, 0.02);
  g.add(hk);
  return g;
}

function addHookPreview(meta = {}, hookScale = 1) {
  const hook = buildHookObject(meta, hookScale);
  hook.rotation.set(Math.PI / 2, meta.mode === 'sea' ? -0.22 : 0.38, 0);
  return hook;
}

function addIceRig(meta = {}) {
  const g = new THREE.Group();
  const bobber = springBobber();
  bobber.rotation.z = 0.34;
  bobber.position.set(-0.16, 0.1, 0);
  bobber.scale.setScalar(0.92);
  g.add(bobber);
  const jig = buildHookObject({ ...meta, mode: 'ice' }, 1.08);
  jig.rotation.set(Math.PI / 2, 0.54, 0.36);
  jig.position.set(0.26, -0.18, 0.06);
  g.add(jig);
  return g;
}

function makeLanding(kind) {
  if (kind === 'auto') return makeLandingAutoRack();
  if (kind === 'net') {
    const net = createLandingNet();
    net.setLength(1.64);
    net.update(0, 0, { sway: 0.14, wet: 0 });
    net.root.rotation.set(0.2, 0.88, 0.08);
    return net.root;
  }
  if (kind === 'gaff') {
    const gaff = createSeaGaff();
    gaff.root.rotation.set(0.14, 0.78, -0.08);
    return gaff.root;
  }
  const harpoon = createHarpoonRig();
  harpoon.root.rotation.set(0.1, 0.82, -0.08);
  return harpoon.root;
}

function buildDescriptorObject(desc = {}) {
  const meta = desc.meta || {};
  if (desc.family === 'rod') {
    const rodTheme = resolveRodVisualProfile({ ...(meta.rodSpec || {}), actionId: meta.actionId });
    const wantsPole = meta.rodSpec && meta.rodSpec.kind === 'pole';
    const reelBase = {
      kind: meta.reelKind || 'spin',
      size: meta.reelSize || 1,
      spoolCap: meta.lineStrength || 20,
      spool: meta.lineStrength || 20
    };
    const reelSpec = wantsPole ? null : meta.reelKind === 'fly'
      ? flyReel(buildReelSpecForTheme({ kind: 'fly' }, rodTheme.id, { lineColor: meta.lineColor || lineColorForStrength(meta.lineStrength || 20) }))
      : reelFor(buildReelSpecForTheme(reelBase, rodTheme.id, { lineColor: meta.lineColor || lineColorForStrength(meta.lineStrength || 20) }));
    const studioTint = studioRodTint(meta);
    const rod = createRod3D({
      ...(meta.rodSpec || {}),
      actionId: meta.actionId || (meta.rodSpec && meta.rodSpec.actionId) || rodTheme.id,
      reel: reelSpec,
      handle: meta.handle != null ? meta.handle : (meta.reelKind === 'conv' ? 0.34 : meta.reelKind === 'fly' ? 0.17 : 0.26),
      lineColor: meta.lineColor || lineColorForStrength(meta.lineStrength || 20),
      ...(studioTint || {})
    });
    rod.bend = rod.target = 0.08;
    rod.bendVel = 0;
    rod.update(0);
    rod.group.rotation.set(0.24, 0.92, -0.10);
    return {
      object: rod.group,
      baseRotation: [0.26, -0.78, 0.14],
      targetSpan: 1.42,
      yLift: -0.02,
      focusAxis: 'x',
      focusSpan: 0.28,
      focusBias: [0.23, 0.03, 0.02],
      stageFill: 0.9,
      thumbFill: 0.83,
      camera: { position: [1.38, 0.54, 1.72], lookAt: [0.24, 0.04, 0.02], fov: 21.8, minDistance: 0.82 }
    };
  }

  if (desc.family === 'reel') {
    if (meta.stage === 'line') {
      const spool = buildLineSpoolDisplay(meta);
      spool.rotation.set(0.2, 0.8, -0.08);
      return {
        object: spool,
        baseRotation: [0.12, -0.28, 0.04],
        targetSpan: 1.14,
        stageFill: 0.84,
        thumbFill: 0.86,
        camera: { position: [0.92, 0.52, 1.96], lookAt: [0, 0.01, 0], fov: 27.6 }
      };
    }
    const reel = meta.kind === 'fly'
      ? flyReel(buildReelSpecForTheme({ kind: 'fly' }, meta.actionId || 'M', { lineColor: meta.lineColor || 0xcce26b }))
      : reelFor(buildReelSpecForTheme({
        kind: meta.kind || 'spin',
        size: meta.size || 1,
        spoolCap: meta.lineStrength || 20,
        spool: meta.lineStrength || 20
      }, meta.actionId || 'M', { lineColor: meta.lineColor || lineColorForStrength(meta.lineStrength || 20) }));
    reel.group.rotation.set(0.32, 0.82, 0);
    return {
      object: reel.group,
      baseRotation: [0.18, -0.42, 0.05],
      targetSpan: 1.18,
      focusBias: [0.04, 0.02, 0],
      stageFill: 0.82,
      thumbFill: 0.85,
      camera: { position: [1.06, 0.58, 2.2], lookAt: [0.02, 0.02, 0], fov: 27.4 }
    };
  }

  if (desc.family === 'lure') {
    const lure = buildLureObject(meta.lureId || 'minnow');
    lure.rotation.set(0.26, -0.82, 0.18);
    return { object: lure, baseRotation: [0.2, -0.36, 0.05], targetSpan: 1.1, stageFill: 0.82, thumbFill: 0.85, camera: { position: [0.96, 0.56, 2.02], lookAt: [0, 0.02, 0], fov: 27.6 } };
  }

  if (desc.family === 'fly') {
    const fly = createFly(meta.flyId || 'dry');
    fly.rotation.set(0.62, -0.9, 0.42);
    return { object: fly, baseRotation: [0.24, -0.58, 0.08], targetSpan: 1.02, stageFill: 0.83, thumbFill: 0.86, camera: { position: [0.92, 0.54, 1.9], lookAt: [0, 0.02, 0], fov: 27.2 } };
  }

  if (desc.family === 'float-rig') {
    return { object: addFloatRig(meta.skinId || 'ry', meta.hookScale || 0.78, meta), baseRotation: [0.1, -0.28, 0.02], targetSpan: 1.34, stageFill: 0.81, thumbFill: 0.84, camera: { position: [1, 0.5, 2.08], lookAt: [0, -0.04, 0], fov: 28.4 } };
  }

  if (desc.family === 'hook') {
    const object = addHookPreview(meta, meta.hookScale || 1);
    return { object, baseRotation: [0.18, -0.42, 0.04], targetSpan: 0.94, stageFill: 0.84, thumbFill: 0.86, camera: { position: [0.88, 0.5, 1.84], lookAt: [0.02, 0.01, 0], fov: 27.2 } };
  }

  if (desc.family === 'sea-rig') {
    const rig = liveRig();
    if (rig.hook && rig.hook.parent && rig.hook.parent.remove) rig.hook.parent.remove(rig.hook);
    const hook = buildHookObject(meta, 0.88);
    hook.rotation.set(0.2, -0.62, 0.12);
    hook.position.set(0.36, -0.18, 0.06);
    rig.add(hook);
    rig.rotation.set(-0.1, 0.62, 0.1);
    return { object: rig, baseRotation: [0.1, -0.3, 0.04], targetSpan: 1.38, stageFill: 0.81, thumbFill: 0.84, camera: { position: [1.02, 0.52, 2.08], lookAt: [0.02, -0.04, 0], fov: 27.8 } };
  }

  if (desc.family === 'ice-rig') {
    return { object: addIceRig(meta), baseRotation: [0.12, -0.26, 0.06], targetSpan: 1.34, stageFill: 0.81, thumbFill: 0.84, camera: { position: [0.96, 0.52, 2], lookAt: [0.02, -0.05, 0], fov: 27.8 } };
  }

  if (desc.family === 'bait' || desc.family === 'market' || desc.family === 'chum' || desc.family === 'supply' || desc.family === 'topups') {
    const bid = desc.family === 'chum'
      ? 'dough'
      : desc.family === 'topups'
        ? 'corn'
        : (meta.marketId || meta.baitId || 'bucket');
    const bait = makeBaitObject(bid);
    bait.rotation.set(0.32, 0.72, 0.06);
    return {
      object: bait,
      baseRotation: [0.12, -0.32, 0.04],
      targetSpan: bid === 'bucket' ? 1.42 : 1.14,
      stageFill: bid === 'bucket' ? 0.8 : 0.84,
      thumbFill: bid === 'bucket' ? 0.82 : 0.86,
      camera: { position: [0.94, 0.5, bid === 'bucket' ? 2.02 : 1.9], lookAt: [0.01, bid === 'bucket' ? -0.02 : 0.01, 0], fov: 27.8 }
    };
  }

  if (desc.family === 'live-bait') {
    const live = buildLiveBaitObject(meta);
    live.rotation.set(0.24, 0.7, -0.04);
    return { object: live, baseRotation: [0.12, -0.34, 0.02], targetSpan: 1.44, stageFill: 0.8, thumbFill: 0.83, camera: { position: [0.98, 0.54, 2.02], lookAt: [0.02, -0.02, 0], fov: 27.8 } };
  }

  if (desc.family === 'landing') {
    return {
      object: makeLanding(meta.kind || 'auto'),
      baseRotation: [0.16, -0.58, 0.04],
      targetSpan: meta.kind === 'net' ? 1.72 : 1.86,
      focusAxis: 'x',
      focusSpan: meta.kind === 'net' ? 0.58 : 0.52,
      focusBias: [0.08, 0.02, 0],
      stageFill: 0.79,
      thumbFill: 0.82,
      camera: { position: [1.22, 0.6, 2.16], lookAt: [0.06, 0, 0], fov: 26.4 }
    };
  }

  const fallback = makeCornKernel(0x9ec6eb);
  fallback.scale.setScalar(1.75);
  return { object: fallback, baseRotation: [0, 0, 0], targetSpan: 0.8 };
}

function normalizeObject(info) {
  const wrap = new THREE.Group();
  const obj = info.object;
  wrap.add(obj);
  BOX.setFromObject(obj);
  const size = BOX.getSize(V3);
  const focusSpan = info.focusAxis === 'x'
    ? size.x * (info.focusSpan || 1)
    : info.focusAxis === 'y'
      ? size.y * (info.focusSpan || 1)
      : info.focusAxis === 'z'
        ? size.z * (info.focusSpan || 1)
        : 0;
  const maxDim = Math.max(
    info.focusAxis === 'x' ? focusSpan : size.x,
    info.focusAxis === 'y' ? focusSpan : size.y,
    info.focusAxis === 'z' ? focusSpan : size.z,
    0.001
  );
  const targetSpan = info.targetSpan || 1.18;
  const scale = targetSpan / maxDim;
  obj.scale.multiplyScalar(scale);
  BOX.setFromObject(obj);
  const scaledSize = BOX.getSize(V3B);
  const center = BOX.getCenter(V3.clone());
  if (info.focusBias) {
    center.x += scaledSize.x * (info.focusBias[0] || 0);
    center.y += scaledSize.y * (info.focusBias[1] || 0);
    center.z += scaledSize.z * (info.focusBias[2] || 0);
  }
  obj.position.sub(center);
  obj.position.y += info.yLift || 0;
  return {
    wrap,
    built: info,
    fullSize: scaledSize.clone(),
    frameSize: computeFrameSize(scaledSize, info)
  };
}

function computeFrameSize(size, info) {
  const frame = size.clone();
  if (info.focusAxis === 'x') frame.x = Math.max(0.001, size.x * (info.focusSpan || 1));
  else if (info.focusAxis === 'y') frame.y = Math.max(0.001, size.y * (info.focusSpan || 1));
  else if (info.focusAxis === 'z') frame.z = Math.max(0.001, size.z * (info.focusSpan || 1));
  if (info.frameScale) frame.multiplyScalar(info.frameScale);
  return frame;
}

function createStudio(renderer) {
  let auxGL = null;
  let activeGL = renderer;
  let studioReady = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  camera.position.set(0.98, 0.56, 2.48);
  camera.lookAt(0, 0, 0);
  const hero = new THREE.Group();
  scene.add(hero);
  let backdrop = null;

  function ensureStudioReady() {
    if (studioReady) return;
    studioReady = true;
    auxGL = getSharedAuxRenderer();
    activeGL = auxGL || renderer;
    scene.background = createCycloramaTexture() || new THREE.Color(0xebf0f5);
    scene.environment = createEnvironmentMap(activeGL);
    backdrop = createBackdrop(scene);
    makeLights(scene);
  }

  const thumbCache = new Map();
  const rigCache = new Map();
  let work = Promise.resolve();
  let rt = null;
  let pixelBuffer = null;
  let imgData = null;

  function ensureTarget(width, height) {
    const w = Math.max(8, Math.round(width));
    const h = Math.max(8, Math.round(height));
    if (!rt || rt.width !== w || rt.height !== h) {
      if (rt) rt.dispose();
      rt = new THREE.WebGLRenderTarget(w, h, {
        depthBuffer: true,
        stencilBuffer: false,
        generateMipmaps: false
      });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      pixelBuffer = new Uint8Array(w * h * 4);
    }
    return rt;
  }

  function getCachedHeroRig(desc) {
    ensureStudioReady();
    const key = `${desc.family || ''}|${desc.key || ''}|${desc.title || ''}`;
    let entry = rigCache.get(key);
    if (entry) {
      rigCache.delete(key);
      rigCache.set(key, entry);
      return entry;
    }
    const built = buildDescriptorObject(desc);
    const normalized = normalizeObject(built);
    tunePreviewMaterials(normalized.wrap, activeGL);
    entry = { key, built, normalized, compiled: false, compilePromise: null };
    if (rigCache.size >= 14) {
      const oldestKey = rigCache.keys().next().value;
      const oldest = rigCache.get(oldestKey);
      rigCache.delete(oldestKey);
      if (oldest && oldest.normalized && oldest.normalized.wrap) {
        disposePreviewObject(oldest.normalized.wrap);
      }
    }
    rigCache.set(key, entry);
    return entry;
  }

  function ensureRigCompiledAsync(desc) {
    ensureStudioReady();
    const entry = getCachedHeroRig(desc);
    if (entry.compiled || !auxGL || typeof auxGL.compile !== 'function' || !auxGL.properties) {
      entry.compiled = true;
      return Promise.resolve(entry);
    }
    if (entry.compilePromise) return entry.compilePromise;
    let mats = null;
    hero.clear();
    updateBackdrop(backdrop, desc, entry.built, entry.normalized);
    hero.add(entry.normalized.wrap);
    try {
      mats = auxGL.compile(scene, camera);
    } catch (_) {
      mats = null;
    }
    hero.clear();
    if (!mats || mats.size === 0) {
      entry.compiled = true;
      return Promise.resolve(entry);
    }
    const t0 = performance.now();
    entry.compilePromise = new Promise((resolve) => {
      const poll = () => {
        if ((performance.now() - t0) >= 240) {
          mats.clear();
          entry.compiled = true;
          entry.compilePromise = null;
          resolve(entry);
          return;
        }
        mats.forEach((m) => {
          const mp = auxGL.properties.get(m);
          const prog = mp && mp.currentProgram;
          if (!prog || typeof prog.isReady !== 'function' || prog.isReady()) {
            mats.delete(m);
          }
        });
        if (mats.size === 0) {
          entry.compiled = true;
          entry.compilePromise = null;
          resolve(entry);
          return;
        }
        setTimeout(poll, 10);
      };
      poll();
    });
    return entry.compilePromise;
  }

  function withHero(desc, apply) {
    ensureStudioReady();
    hero.clear();
    const { built, normalized } = getCachedHeroRig(desc);
    updateBackdrop(backdrop, desc, built, normalized);
    hero.add(normalized.wrap);
    hero.rotation.set(...(built.baseRotation || [0, 0, 0]));
    apply(hero, built, normalized);
    hero.clear();
  }

  function renderToCanvas(width, height, desc, rotation = null, mode = 'stage', opts = {}, outCanvas = null) {
    const w = Math.max(8, Math.round(width));
    const h = Math.max(8, Math.round(height));
    const cvs = outCanvas || document.createElement('canvas');
    if (cvs.width !== w) cvs.width = w;
    if (cvs.height !== h) cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (!ctx) return cvs;

    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    withHero(desc, (pivot, built, normalized) => {
      const baseRot = built.baseRotation || [0, 0, 0];
      if (rotation) {
        pivot.rotation.set(baseRot[0] + rotation.x, baseRot[1] + rotation.y, baseRot[2] + rotation.z);
      }
      const cam = mode === 'stage' && built.stageCamera
        ? built.stageCamera
        : mode === 'thumb' && built.thumbCamera
          ? built.thumbCamera
          : (built.camera || {});
      camera.fov = cam.fov || 28;
      const aim = cam.lookAt || [0, 0, 0];
      LOOK.set(aim[0], aim[1], aim[2]);
      const pos = cam.position || [0.98, 0.56, 2.48];
      DIR.set(pos[0] - LOOK.x, pos[1] - LOOK.y, pos[2] - LOOK.z);
      if (DIR.lengthSq() < 1e-6) DIR.set(0.42, 0.24, 1);
      DIR.normalize();
      const frame = normalized.frameSize || normalized.fullSize || FRAME.set(1, 1, 1);
      const radius = Math.max(0.08, frame.length() * 0.5);
      const halfV = THREE.MathUtils.degToRad(camera.fov) * 0.5;
      const halfH = Math.atan(Math.tan(halfV) * aspect);
      const fillBase = THREE.MathUtils.clamp(
        mode === 'thumb' ? (built.thumbFill || built.frameFill || 0.84) : (built.stageFill || built.frameFill || 0.8),
        0.78,
        0.86
      );
      const zoom = THREE.MathUtils.clamp(opts.zoom || 0, -1.2, 1.6);
      const fill = THREE.MathUtils.clamp(fillBase + zoom * 0.045, 0.72, 0.94);
      const fitAngle = Math.max(0.16, Math.min(halfV, halfH) * fill);
      const baseDistance = radius / Math.sin(fitAngle);
      const distance = Math.max((cam.minDistance || 0), THREE.MathUtils.clamp(baseDistance * (1 - zoom * 0.18), baseDistance * 0.52, baseDistance * 1.9));
      camera.position.copy(LOOK).addScaledVector(DIR, distance);
      camera.near = Math.max(0.01, distance - radius * 2.6);
      camera.far = Math.max(12, distance + radius * 5.2);
      camera.lookAt(LOOK);
      camera.updateProjectionMatrix();

      if (auxGL) {
        if (auxGL.domElement.width !== w || auxGL.domElement.height !== h) {
          auxGL.setSize(w, h, false);
        }
        auxGL.autoClear = true;
        auxGL.setClearColor(0xebf0f5, 1);
        auxGL.clear(true, true, true);
        auxGL.render(scene, camera);
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(auxGL.domElement, 0, 0, w, h);
        return;
      }

      const target = ensureTarget(w, h);
      const prevTarget = activeGL.getRenderTarget();
      const prevAutoClear = activeGL.autoClear;
      const prevClear = activeGL.getClearColor(COLOR.clone());
      const prevAlpha = activeGL.getClearAlpha();
      activeGL.autoClear = true;
      activeGL.setRenderTarget(target);
      activeGL.setClearColor(0xebf0f5, 1);
      activeGL.clear(true, true, true);
      activeGL.render(scene, camera);
      activeGL.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixelBuffer);
      activeGL.setRenderTarget(prevTarget);
      activeGL.setClearColor(prevClear, prevAlpha);
      activeGL.autoClear = prevAutoClear;

      imgData = imgData && imgData.width === w && imgData.height === h ? imgData : ctx.createImageData(w, h);
      const out = imgData.data;
      const rowStride = w * 4;
      for (let y = 0; y < h; y++) {
        const srcOff = (h - 1 - y) * rowStride;
        out.set(pixelBuffer.subarray(srcOff, srcOff + rowStride), y * rowStride);
      }
      ctx.putImageData(imgData, 0, 0);
    });
    return cvs;
  }

  const nextThumbFrame = () => new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && (typeof document === 'undefined' || !document.hidden)) {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });

  function queue(task) {
    work = work.then(nextThumbFrame, nextThumbFrame).then(task, task);
    return work;
  }

  function thumbKeyFor(desc, width, height) {
    return `${desc.key || desc.title || desc.family}:${width}x${height}`;
  }

  function renderThumb(desc, width = 300, height = 168, force = false, isAlive = null) {
    const key = thumbKeyFor(desc, width, height);
    if (!force && thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
    return queue(async () => {
      if (!force && thumbCache.has(key)) return thumbCache.get(key);
      if (typeof isAlive === 'function' && !isAlive()) return '';
      await ensureRigCompiledAsync(desc);
      if (typeof isAlive === 'function' && !isAlive()) return '';
      await nextThumbFrame();
      if (typeof isAlive === 'function' && !isAlive()) return '';
      const canvas = renderToCanvas(Math.round(width * 1.5), Math.round(height * 1.5), desc, null, 'thumb');
      if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && URL.createObjectURL) {
        return new Promise((resolve) => {
          canvas.toBlob((blob) => {
            if (!blob) {
              const fallback = canvas.toDataURL('image/jpeg', 0.86);
              thumbCache.set(key, fallback);
              resolve(fallback);
              return;
            }
            const url = URL.createObjectURL(blob);
            thumbCache.set(key, url);
            resolve(url);
          }, 'image/jpeg', 0.86);
        });
      }
      const url = canvas.toDataURL('image/jpeg', 0.86);
      thumbCache.set(key, url);
      return url;
    });
  }

  function attachThumbnail(host, desc) {
    if (!host || !desc) return;
    host.innerHTML = '';
    host.style.setProperty('--arm-preview-accent', hex(desc.accent));
    if (paintStillFigure(host, desc, 'thumb')) return;
    const img = document.createElement('img');
    img.alt = desc.title || 'gear preview';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.className = 'arm-gear-art';
    host.append(img);
    renderThumb(desc, 300, 168, false, () => img.isConnected).then((url) => {
      if (img.isConnected && url) img.src = url;
    }).catch(() => {});
  }

  function mountStage(host, initialDesc) {
    const viewport = document.createElement('div');
    viewport.className = 'arm-stage-viewport';
    const still = document.createElement('div');
    still.className = 'arm-preview-still';
    const canvas = document.createElement('canvas');
    canvas.className = 'arm-preview-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    host.innerHTML = '';
    viewport.append(still, canvas);
    host.append(viewport);
    const state = {
      canvas,
      still,
      desc: initialDesc,
      view: 'still',
      yaw: 0,
      pitch: 0,
      zoom: 0,
      pointerId: null,
      dragX: 0,
      dragY: 0,
      dragStamp: 0,
      velYaw: 0,
      velPitch: 0,
      move: null,
      up: null,
      frameId: 0,
      spinStamp: 0,
      cruiseTimer: 0,
      inertiaActive: false,
      inertiaStamp: 0,
      resizeObserver: null
    };

    const _euler = new THREE.Euler();
    let paintQueued = false;

    function fitCanvas() {
      const w = Math.max(160, Math.round(host.clientWidth || 160));
      const h = Math.max(84, Math.round(host.clientHeight || 84));
      const dpr = Math.max(1.25, Math.min(1.75, (typeof window !== 'undefined' && window.devicePixelRatio) || 1.5));
      state.canvas.width = Math.round(w * dpr);
      state.canvas.height = Math.round(h * dpr);
    }

    function paint() {
      if (!state.desc || state.view !== '3d' || paintQueued) return;
      paintQueued = true;
      window.requestAnimationFrame(() => {
        paintQueued = false;
        if (!canvas.isConnected || state.view !== '3d' || !state.desc) return;
        const targetDesc = state.desc;
        ensureStudioReady();
        const entry = getCachedHeroRig(targetDesc);
        if (!entry.compiled && auxGL) {
          ensureRigCompiledAsync(targetDesc).then(() => {
            if (canvas.isConnected && state.view === '3d' && state.desc === targetDesc) paint();
          });
          return;
        }
        _euler.set(state.pitch, state.yaw, 0);
        renderToCanvas(
          state.canvas.width,
          state.canvas.height,
          targetDesc,
          _euler,
          'stage',
          { zoom: state.zoom },
          state.canvas
        );
      });
    }

    function stopAnimator() {
      if (state.frameId) {
        window.cancelAnimationFrame(state.frameId);
        state.frameId = 0;
      }
      state.inertiaStamp = 0;
    }

    function clearCruiseTimer() {
      if (state.cruiseTimer) {
        clearTimeout(state.cruiseTimer);
        state.cruiseTimer = 0;
      }
    }

    function scheduleCruise() {
      clearCruiseTimer();
      if (!canvas.isConnected || state.view !== '3d' || state.pointerId != null || state.inertiaActive) return;
      state.cruiseTimer = window.setTimeout(() => {
        state.cruiseTimer = 0;
        if (!canvas.isConnected || state.view !== '3d' || state.pointerId != null || state.inertiaActive) return;
        state.yaw += 0.026;
        state.spinStamp = performance.now();
        paint();
        scheduleCruise();
      }, 70);
    }

    function tick(ts) {
      if (!canvas.isConnected || state.view !== '3d' || !state.inertiaActive) {
        state.inertiaActive = false;
        state.frameId = 0;
        state.inertiaStamp = 0;
        return;
      }
      const dt = state.inertiaStamp ? Math.max(1 / 120, Math.min(0.05, (ts - state.inertiaStamp) * 0.001)) : (1 / 60);
      state.inertiaStamp = ts;
      state.yaw += state.velYaw * dt;
      state.pitch = Math.max(-0.55, Math.min(0.55, state.pitch + state.velPitch * dt));
      const damping = Math.exp(-dt * 5.2);
      state.velYaw *= damping;
      state.velPitch *= damping;
      paint();
      if (Math.hypot(state.velYaw, state.velPitch) <= 0.002) {
        state.velYaw = 0;
        state.velPitch = 0;
        state.inertiaActive = false;
        state.frameId = 0;
        state.inertiaStamp = 0;
        scheduleCruise();
        return;
      }
      state.frameId = window.requestAnimationFrame(tick);
    }

    function stopDragging() {
      if (state.pointerId != null) {
        try { canvas.releasePointerCapture(state.pointerId); } catch (_) {}
      }
      state.pointerId = null;
      if (state.move) window.removeEventListener('pointermove', state.move);
      if (state.up) {
        window.removeEventListener('pointerup', state.up);
        window.removeEventListener('pointercancel', state.up);
      }
      state.move = null;
      state.up = null;
    }

    let wheelBound = false;
    const onCanvasWheel = (e) => {
      if (state.view !== '3d') return;
      e.preventDefault();
      e.stopPropagation();
      const delta = Math.max(-1, Math.min(1, e.deltaY / 120));
      state.zoom = THREE.MathUtils.clamp(state.zoom - delta * 0.14, -1.2, 1.6);
      paint();
    };
    const syncInteractiveMode = () => {
      const is3D = state.view === '3d';
      canvas.style.pointerEvents = is3D ? 'auto' : 'none';
      if (is3D && !wheelBound) {
        canvas.addEventListener('wheel', onCanvasWheel, { passive: false });
        wheelBound = true;
      } else if (!is3D && wheelBound) {
        canvas.removeEventListener('wheel', onCanvasWheel);
        wheelBound = false;
      }
      if (is3D) {
        if (!state.inertiaActive && state.pointerId == null) scheduleCruise();
      } else {
        clearCruiseTimer();
        state.inertiaActive = false;
        state.velYaw = 0;
        state.velPitch = 0;
        stopAnimator();
      }
    };

    function startInertia() {
      clearCruiseTimer();
      if (state.view !== '3d') return;
      if (Math.hypot(state.velYaw, state.velPitch) <= 0.002) {
        state.velYaw = 0;
        state.velPitch = 0;
        state.inertiaActive = false;
        stopAnimator();
        scheduleCruise();
        return;
      }
      state.inertiaActive = true;
      state.inertiaStamp = 0;
      if (!state.frameId) state.frameId = window.requestAnimationFrame(tick);
    }

    const onPointerDown = (e) => {
      if (state.view !== '3d') return;
      clearCruiseTimer();
      state.inertiaActive = false;
      state.velYaw = 0;
      state.velPitch = 0;
      stopAnimator();
      state.pointerId = e.pointerId;
      state.dragX = e.clientX;
      state.dragY = e.clientY;
      state.dragStamp = Number.isFinite(e.timeStamp) ? e.timeStamp : performance.now();
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      state.move = (ev) => {
        if (state.pointerId == null || ev.pointerId !== state.pointerId) return;
        const dx = ev.clientX - state.dragX;
        const dy = ev.clientY - state.dragY;
        const deltaYaw = dx * 0.012;
        const deltaPitch = dy * 0.008;
        state.dragX = ev.clientX;
        state.dragY = ev.clientY;
        state.yaw += deltaYaw;
        state.pitch = Math.max(-0.55, Math.min(0.55, state.pitch + deltaPitch));
        const stamp = Number.isFinite(ev.timeStamp) ? ev.timeStamp : performance.now();
        const dt = Math.max(0.008, (stamp - (state.dragStamp || stamp)) * 0.001);
        state.dragStamp = stamp;
        state.velYaw = THREE.MathUtils.lerp(state.velYaw, deltaYaw / dt, 0.38);
        state.velPitch = THREE.MathUtils.lerp(state.velPitch, deltaPitch / dt, 0.38);
        paint();
      };
      state.up = (ev) => {
        if (state.pointerId != null && ev.pointerId === state.pointerId) {
          stopDragging();
          startInertia();
        }
      };
      window.addEventListener('pointermove', state.move);
      window.addEventListener('pointerup', state.up);
      window.addEventListener('pointercancel', state.up);
    };
    canvas.addEventListener('pointerdown', onPointerDown);

    const onCanvasDblClick = () => {
      if (state.view !== '3d') return;
      clearCruiseTimer();
      state.inertiaActive = false;
      state.velYaw = 0;
      state.velPitch = 0;
      stopAnimator();
      state.yaw = 0;
      state.pitch = 0;
      state.zoom = 0;
      paint();
      scheduleCruise();
    };
    canvas.addEventListener('dblclick', onCanvasDblClick);

    fitCanvas();
    paintStillFigure(still, initialDesc, 'stage', { stageHost: host });
    host.dataset.previewView = state.view;
    syncInteractiveMode();
    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(() => {
        fitCanvas();
        if (state.view === '3d') paint();
      });
      state.resizeObserver.observe(host);
    }

    return {
      setDescriptor(desc, opts = {}) {
        state.desc = desc;
        state.yaw = 0;
        state.pitch = 0;
        state.zoom = 0;
        state.velYaw = 0;
        state.velPitch = 0;
        state.inertiaActive = false;
        stopAnimator();
        clearCruiseTimer();
        paintStillFigure(still, desc, 'stage', { ...opts, stageHost: host });
        if (state.view === '3d') paint();
        if (state.view === '3d') scheduleCruise();
      },
      setStillUrl(url, alt = '') {
        syncStageStillUrl(still, url, alt, host);
      },
      setView(view) {
        state.view = view === 'still' ? 'still' : '3d';
        if (state.view !== '3d') stopDragging();
        host.dataset.previewView = state.view;
        syncInteractiveMode();
        if (state.view === '3d') {
          fitCanvas();
          paint();
        }
      },
      getView() {
        return state.view;
      },
      refreshLureColorway(kind) {
        // Clear rigCache for this lure so it gets rebuilt with the new colorway
        for (const key of rigCache.keys()) {
          if (key.includes(`lure:${kind}`) || key.includes(`lure:sea:${kind}`) || key.includes(`fly:${kind}`)) {
            const entry = rigCache.get(key);
            if (entry && entry.normalized && entry.normalized.wrap) disposePreviewObject(entry.normalized.wrap);
            rigCache.delete(key);
          }
        }
        if (state.view === '3d') paint();
      },
      destroy() {
        stopDragging();
        clearCruiseTimer();
        state.inertiaActive = false;
        state.velYaw = 0;
        state.velPitch = 0;
        stopAnimator();
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('dblclick', onCanvasDblClick);
        if (wheelBound) {
          canvas.removeEventListener('wheel', onCanvasWheel);
          wheelBound = false;
        }
        if (still && still._fadeTimer) {
          clearTimeout(still._fadeTimer);
          still._fadeTimer = 0;
        }
        if (state.resizeObserver) state.resizeObserver.disconnect();
        host.innerHTML = '';
      }
    };
  }

  return { attachThumbnail, mountStage };
}

export function createGearPreviewStudio(game) {
  const renderer = game && game.engine && game.engine.renderer;
  if (!renderer) return noOpStudio();
  if (!STUDIO_BY_RENDERER.has(renderer)) STUDIO_BY_RENDERER.set(renderer, createStudio(renderer));
  return STUDIO_BY_RENDERER.get(renderer);
}
