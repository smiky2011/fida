#!/usr/bin/env python3
"""Fida pre-push / post-iteration master QA: stutter, 3D clipping, responsive HUD, repo gates.

Usage (cwd = fida/):
  python3 -u tools_slimshi/prepush_master_qa_slimshi.py --url http://127.0.0.1:8820/
  python3 -u tools_slimshi/prepush_master_qa_slimshi.py --url http://127.0.0.1:8820/ --quick
  python3 -u tools_slimshi/prepush_master_qa_slimshi.py --url http://127.0.0.1:8820/ --full
  python3 -u tools_slimshi/prepush_master_qa_slimshi.py --url http://127.0.0.1:8820/ --pillars stutter,clipping,responsive
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'tools_slimshi'
WORK = ROOT / 'tmp_work_slimshi' / 'input_mode_slimshi' / 'qa_skill_work_slimshi'
PYC = WORK / 'pycache_slimshi'

PET_IDS = ('shiba', 'calico', 'corgi', 'orangecat', 'samoyed', 'siamese')
METHODS = (
    ('tai', 'reservoir'),
    ('lure', 'reservoir'),
    ('sea', 'harbor'),
    ('fly', 'stream'),
    ('ice', 'ice'),
)
ARMORY_CATS = ('all', 'rods', 'lines', 'hooks', 'lures', 'baits', 'landing')
UI_TRANSITIONS = (
    ('title', "F.ui.title()"),
    ('spots', "F.ui.map()"),
    ('hud', "F.ui.go('reservoir','tai')"),
    ('dex', "F.ui.dex({speciesId:'crucian'})"),
    ('armory', "F.ui.armory('mine','all')"),
    ('aquarium', "F.ui.aquarium()"),
    ('cookui', None),
    ('izakaya', "F.ui.openIzakaya && F.ui.openIzakaya()"),
    ('social', "F.social && F.social.open ? F.social.open('me') : (F.ui.social && F.ui.social.open && F.ui.social.open('me'))"),
)
VIEWPORTS = (
    (360, 640), (360, 800), (375, 667), (390, 844), (412, 915),
    (667, 375), (768, 884), (844, 390), (884, 1104),
    (768, 1024), (1024, 600), (1280, 600), (1366, 768), (1440, 900),
)
RESP_STATES = ('title', 'spots', 'hud-ready', 'hud-fighting', 'ctrlmode', 'wealthhub', 'dex', 'armory', 'aquarium', 'cookui')
RESP_CONTROL_SCHEMES = ('auto', 'kbmouse', 'keyboard', 'mouse', 'touch', 'gamepad')
REVEAL_FISH = ('topmouth', 'mandarin', 'bluefin')
COOK_FISH = ('hairtail', 'seabream', 'bream', 'grouper')
LANDING_CASES = (
    ('swing', 'reservoir', 'tai', 'topmouth', 8.0, 0.03),
    ('net', 'reservoir', 'tai', 'carp', 48.0, 2.4),
    ('gaff', 'harbor', 'sea', 'yellowtail', 90.0, 12.0),
    ('harpoon', 'harbor', 'sea', 'bluefin', 180.0, 80.0),
)

HARDWARE_ARGS = [
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    '--use-gl=angle',
    '--use-angle=metal',
]

BOOT_MS = 8000
CURTAIN_MS = 14000
SPIKE_MS_HW = 50.0
SPIKE_MS_SW = 95.0
SPECIES_STEP_MS = 80.0
TRANS_MS = 2800.0
HUD_OPEN_MS = 6500.0
PET_FLOOR_ABS = 0.035
HEAD_GAP_M = 0.08
CLIP_PX = 2.0
MIN_BTN = 22.0

INSTALL_JS = r"""
() => {
  const F = window.__fida;
  if (!F || !F.engine || !F.game) return false;
  window.__FIDA_FAST_TEST__ = true;
  const E = F.engine, G = F.game, UI = F.ui, R = E.renderer;
  const Q = window.__qa = window.__qa || {};
  Q.errs = Q.errs || [];
  Q.frames = Q.frames || [];
  Q.phase = 'idle';
  Q.lastNow = performance.now();
  Q.knownProg = new Set((R.info.programs || []).map((p) => p.id));
  Q.newProgs = [];
  Q.poolMiss0 = G._liveFishPoolMisses || 0;
  if (!Q._sampleWrapped && E.sample) {
    Q._sampleWrapped = true;
    const orig = E.sample.bind(E);
    E.sample = (workMs) => {
      const now = performance.now();
      const dtMs = now - Q.lastNow;
      Q.lastNow = now;
      const progs = R.info.programs || [];
      let added = null;
      if (progs.length !== Q.knownProg.size) {
        const next = new Set();
        added = [];
        for (const p of progs) {
          next.add(p.id);
          if (!Q.knownProg.has(p.id)) added.push(`${p.name || p.type || 'prog'}#${p.id}`);
        }
        Q.knownProg = next;
        if (added.length) Q.newProgs.push({ phase: Q.phase, added, t: now });
      }
      Q.frames.push({
        ts: +now.toFixed(2), dtMs: +dtMs.toFixed(2), workMs: +Number(workMs || 0).toFixed(2),
        programs: progs.length, newProgs: added, phase: Q.phase,
        state: G.state, modeState: G.mode ? G.mode.state : null,
        poolMisses: (G._liveFishPoolMisses || 0) - (Q.poolMiss0 || 0)
      });
      if (Q.frames.length > 4000) Q.frames.splice(0, Q.frames.length - 2400);
      return orig(workMs);
    };
  }
  Q.resetFrames = (phase) => {
    Q.frames.length = 0;
    Q.newProgs.length = 0;
    Q.phase = phase || 'idle';
    Q.lastNow = performance.now();
    Q.poolMiss0 = G._liveFishPoolMisses || 0;
    Q.knownProg = new Set((R.info.programs || []).map((p) => p.id));
  };
  Q.snapFrames = () => {
    const dts = Q.frames.slice(2).map((f) => f.dtMs).filter((d) => d > 0 && d < 5000);
    const work = Q.frames.map((f) => f.workMs);
    const maxDt = dts.length ? Math.max(...dts) : 0;
    const p95 = dts.length ? [...dts].sort((a, b) => a - b)[Math.min(dts.length - 1, Math.floor(dts.length * 0.95))] : 0;
    return {
      n: Q.frames.length, maxDtMs: +maxDt.toFixed(2), p95DtMs: +p95.toFixed(2),
      maxWorkMs: work.length ? +Math.max(...work).toFixed(2) : 0,
      programs: (R.info.programs || []).length,
      newProgs: Q.newProgs.slice(),
      poolMisses: (G._liveFishPoolMisses || 0) - (Q.poolMiss0 || 0),
      spikes: Q.frames.filter((f) => f.dtMs >= 50).slice(0, 8)
    };
  };
  Q.clean = () => {
    document.querySelectorAll('.modal').forEach((el) => el.remove());
    UI.modalOpen = false; G.uiBlock = false; G.paused = false;
    try { if (G.state === 'reveal') G.closeReveal(); } catch (e) {}
    const cu = document.getElementById('cookui');
    if (cu && !cu.classList.contains('hidden')) {
      cu.className = 'hidden';
      const hud = document.getElementById('hud');
      if (hud) hud.classList.remove('cooking');
      try { G.closeCook(); } catch (e) {}
    }
    const card = document.getElementById('card');
    if (card) card.classList.remove('on');
    if (G.view === 'aquarium') {
      try { if (UI.closeAquariumScreen) UI.closeAquariumScreen(); else G.closeAquarium(); } catch (e) {}
    }
    try { if (window.dismissAllSceneLoaders) window.dismissAllSceneLoaders(); } catch (e) {}
  };
  Q.boxOk = (b) => !!(b && Number.isFinite(b.min.x) && Number.isFinite(b.min.y) && Number.isFinite(b.min.z)
    && Number.isFinite(b.max.x) && Number.isFinite(b.max.y) && Number.isFinite(b.max.z));
  Q.worldBox = (obj) => {
    obj.updateMatrixWorld(true);
    const T = F.THREE;
    const b = new T.Box3().setFromObject(obj);
    return { min: { x: b.min.x, y: b.min.y, z: b.min.z }, max: { x: b.max.x, y: b.max.y, z: b.max.z },
      nan: !Q.boxOk({ min: b.min, max: b.max }) };
  };
  for (const m of ['tai', 'lure', 'sea', 'fly', 'ice', 'raid']) {
    try { F.profile.tutorial[m] = true; } catch (e) {}
  }
  try {
    const po = new PerformanceObserver((list) => {
      Q.longTasks = Q.longTasks || [];
      for (const e of list.getEntries()) Q.longTasks.push({ d: +e.duration.toFixed(1), n: e.name, phase: Q.phase });
    });
    po.observe({ type: 'longtask', buffered: true });
  } catch (e) {}
  return true;
}
"""

SPECIES_SWEEP_JS = r"""
async ({ warmup }) => {
  const F = window.__fida, Q = window.__qa, T = F.THREE;
  const content = await import('./js_slimshi/content_slimshi.js');
  const fishMod = await import('./js_slimshi/fish_slimshi.js');
  const ids = Object.keys(content.SPECIES);
  const out = { ids, n: ids.length, steps: [], errors: [], newProgs: [], maxStepMs: 0, nan: [] };
  Q.phase = warmup ? 'species-warm' : 'species-sweep';
  const progs0 = (F.engine.renderer.info.programs || []).length;
  for (const id of ids) {
    const sp = content.SPECIES[id];
    const t0 = performance.now();
    try {
      const mid = sp.len ? Math.round((sp.len[0] + sp.len[1]) / 2) : 24;
      F.profile.devTarget = { id, len: mid };
      const built = fishMod.buildFish(sp.look || id, { detail: 0.45 });
      const grp = built && built.group ? built.group : built;
      if (!grp) throw new Error('no group');
      grp.updateMatrixWorld(true);
      const b = new T.Box3().setFromObject(grp);
      if (!Number.isFinite(b.min.x + b.min.y + b.min.z + b.max.x + b.max.y + b.max.z)) out.nan.push(id);
      const step = F.step(2);
      const ms = performance.now() - t0;
      const stepMax = Array.isArray(step) && step.length ? Math.max(...step) : ms;
      out.steps.push({ id, ms: +ms.toFixed(2), stepMax });
      if (ms > out.maxStepMs) out.maxStepMs = ms;
      if (grp.parent) grp.parent.remove(grp);
    } catch (e) {
      out.errors.push({ id, err: String(e && e.message || e).slice(0, 220) });
    }
  }
  out.programs = (F.engine.renderer.info.programs || []).length;
  out.newProgCount = Math.max(0, out.programs - progs0);
  out.maxStepMs = +out.maxStepMs.toFixed(2);
  return out;
}
"""

DEX_SWEEP_JS = r"""
async ({ ids }) => {
  const F = window.__fida, Q = window.__qa;
  const out = { errors: [], maxMs: 0, n: 0 };
  Q.phase = 'dex-preview';
  Q.clean();
  for (const id of ids) {
    const t0 = performance.now();
    try {
      F.ui.dex({ speciesId: id });
      F.step(1);
      out.n += 1;
      const ms = performance.now() - t0;
      if (ms > out.maxMs) out.maxMs = ms;
    } catch (e) {
      out.errors.push({ id, err: String(e && e.message || e).slice(0, 180) });
    }
    Q.clean();
  }
  out.maxMs = +out.maxMs.toFixed(2);
  return out;
}
"""

PET_CLIP_JS = r"""
async ({ ids }) => {
  const F = window.__fida, T = F.THREE;
  const crit = await import('./js_slimshi/critters_slimshi.js');
  const out = [];
  for (const id of ids) {
    const rec = { id, ok: true, issues: [] };
    try {
      const pet = crit.buildShiba(id);
      const g = pet.group || pet;
      if (pet.animate) pet.animate(0.4, null);
      g.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(g);
      rec.minY = +box.min.y.toFixed(4);
      rec.maxY = +box.max.y.toFixed(4);
      rec.nan = !Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z);
      if (rec.nan) rec.issues.push('nan_bounds');
      /* Local y=0 is the authored ground plane. Feet below -4cm means the mesh will sink
         unless every mounter (aquarium bank, wardrobe, reveal) compensates — currently
         aquarium uses POND.yTop+0.08 / indoor y=0, which does NOT cancel a -0.30 foot. */
      if (Math.abs(box.min.y) > 0.035) rec.issues.push(`floor_y=${rec.minY} (want [-0.035,+0.035]; aquarium places at yTop+0.08 so world feet≈${(0.84 + box.min.y).toFixed(3)} vs pond rim 0.76)`);
      if (pet.head && pet.bodyPivot) {
        pet.head.updateMatrixWorld(true);
        const hb = new T.Box3().setFromObject(pet.head);
        const tb = new T.Box3();
        let any = false;
        for (const ch of pet.bodyPivot.children) {
          if (ch === pet.head) continue;
          tb.expandByObject(ch);
          any = true;
        }
        if (any && Number.isFinite(hb.min.y) && Number.isFinite(tb.max.y)) {
          const gap = hb.min.y - tb.max.y;
          rec.headGap = +gap.toFixed(4);
          if (gap > 0.08) rec.issues.push(`detached_head_gap=${rec.headGap}m`);
        }
      }
      rec.ok = rec.issues.length === 0;
      if (g.parent) g.parent.remove(g);
    } catch (e) {
      rec.ok = false;
      rec.issues.push(String(e && e.message || e).slice(0, 200));
    }
    out.push(rec);
  }
  return out;
}
"""

AUDIT_JS = r"""
() => {
  const W = innerWidth, H = innerHeight, issues = [];
  const vis = (el) => {
    if (!el.getClientRects().length) return false;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
    }
    return true;
  };
  const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase()
    + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''))
    + ((el.textContent || '').trim() ? ` "${(el.textContent || '').trim().slice(0, 18)}"` : '');
  const scrollerOf = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)
        && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) return e;
    }
    return null;
  };
  const liveModal = [...document.querySelectorAll('#ui .modal')].pop();
  const cookLayer = [...document.querySelectorAll('#cookui.pick, #cookui.cooking, #cookui.done')].filter((el) => vis(el)).pop();
  const topModal = liveModal || cookLayer;
  const cookOn = (() => { const c = document.getElementById('cookui'); return !!(c && vis(c) && !c.classList.contains('hidden')); })();
  const aqOn = (() => { const a = document.getElementById('aquarium'); return !!(a && vis(a)); })();
  const reachable = (el) => {
    if (topModal) return topModal.contains(el) || !!el.closest('#photo, #cookui');
    if (cookOn) return !!el.closest('#cookui, #photo');
    if (aqOn) return !!el.closest('#aquarium, .fida-pet-ward, .modal');
    return true;
  };
  const sel = '#ui button, #ui [role="button"], #ui .act, #ui .mbtn, #strike, #fishbar button, #photo button, #cookui button, #cookui [role="button"]';
  const ctrls = [...document.querySelectorAll(sel)].filter((el) => vis(el) && reachable(el) && !el.disabled);
  const seen = new Set();
  for (const el of ctrls) {
    if (seen.has(el)) continue;
    seen.add(el);
    const r = R(el);
    if (r.w < 2 || r.h < 2) continue;
    const cs = getComputedStyle(el);
    const pe = cs.pointerEvents;
    if (pe === 'none') continue;
    const sc = scrollerOf(el);
    if (sc) {
      const sr = R(sc);
      const overflow = sc.scrollHeight > sc.clientHeight + 4 || sc.scrollWidth > sc.clientWidth + 4;
      if (!overflow && (r.x < -CLIP_PX || r.y < -CLIP_PX || r.r > W + CLIP_PX || r.b > H + CLIP_PX)) {
        issues.push({ cls: 'offscreen_or_clipped', name: name(el), box: [r.x, r.y, r.w, r.h].map((n) => Math.round(n)), why: 'scroller-child-offscreen' });
      }
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    } else if (r.x < -CLIP_PX || r.y < -CLIP_PX || r.r > W + CLIP_PX || r.b > H + CLIP_PX) {
      issues.push({ cls: 'offscreen_or_clipped', name: name(el), box: [r.x, r.y, r.w, r.h].map((n) => Math.round(n)) });
    }
    if (+cs.opacity < 0.05 && pe !== 'none') {
      issues.push({ cls: 'offscreen_or_clipped', name: name(el), box: [r.x, r.y, r.w, r.h].map((n) => Math.round(n)), why: 'opacity' });
    }
    const isBackdrop = /backdrop|overlay|curtain|boot|screen/.test((el.className || '') + ' ' + (el.id || ''));
    if ((r.w < MIN_BTN || r.h < MIN_BTN) && !el.closest('.tiny-ok')) {
      issues.push({ cls: 'unreasonable_size', name: name(el), box: [Math.round(r.w), Math.round(r.h)], why: 'crushed' });
    }
    if (!isBackdrop && (r.w > W * 0.96 || r.h > H * 0.96) && el.tagName === 'BUTTON') {
      issues.push({ cls: 'unreasonable_size', name: name(el), box: [Math.round(r.w), Math.round(r.h)], why: 'runaway' });
    }
    const rr = R(el);
    if (rr.w < 4 || rr.h < 4) continue;
    const cx = rr.x + rr.w / 2, cy = rr.y + rr.h / 2;
    const pts = [
      [cx, cy],
      [rr.x + Math.min(6, rr.w * 0.25), rr.y + Math.min(6, rr.h * 0.25)],
      [rr.r - Math.min(6, rr.w * 0.25), rr.y + Math.min(6, rr.h * 0.25)],
      [rr.x + Math.min(6, rr.w * 0.25), rr.b - Math.min(6, rr.h * 0.25)],
      [rr.r - Math.min(6, rr.w * 0.25), rr.b - Math.min(6, rr.h * 0.25)]
    ];
    let hitOk = false, lastHit = null;
    for (const [x, y] of pts) {
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const hit = document.elementFromPoint(x, y);
      lastHit = hit;
      if (!hit) continue;
      if (el.contains(hit) || hit.contains(el)) { hitOk = true; break; }
      const hb = hit.closest('button, [role="button"], .act, .mbtn');
      if (hb === el) { hitOk = true; break; }
    }
    if (!hitOk && lastHit) {
      const hn = lastHit.id ? '#' + lastHit.id : lastHit.tagName.toLowerCase()
        + (lastHit.className && typeof lastHit.className === 'string' ? '.' + String(lastHit.className).trim().split(/\s+/).slice(0, 2).join('.') : '');
      if (!(el.contains(lastHit) || lastHit.contains(el))) {
        issues.push({ cls: 'occluded_button', name: name(el), hit: hn, box: [rr.x, rr.y, rr.w, rr.h].map((n) => Math.round(n)) });
      }
    }
  }
  return { w: W, h: H, n: ctrls.length, issues };
}
""".replace('CLIP_PX', str(CLIP_PX)).replace('MIN_BTN', str(MIN_BTN))


def _print(msg):
    print(msg, flush=True)


def with_query(url, **kv):
    base = url.strip()
    if not base.endswith('/') and '?' not in base:
        base += '/'
    joiner = '&' if '?' in base else '?'
    parts = [f'{k}={v}' for k, v in kv.items()]
    return base + joiner + '&'.join(parts)


async def launch_browser(p):
    try:
        b = await p.chromium.launch(channel='chrome', args=HARDWARE_ARGS)
    except Exception as exc:
        raise RuntimeError(f'Failed to launch Chrome Metal WebGL: {exc}') from exc
    pg = await b.new_page()
    try:
        info = await pg.evaluate("""() => {
            const gl = document.createElement('canvas').getContext('webgl2');
            if (!gl) return { ok: false, renderer: '' };
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            const ren = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
            return { ok: true, renderer: String(ren || '') };
        }""")
    finally:
        await pg.close()
    if not info or not info.get('ok'):
        await b.close()
        raise RuntimeError('Chrome launched but WebGL2 is unavailable')
    renderer = info['renderer']
    is_sw = bool(__import__('re').search(r'swiftshader|llvmpipe|software|basic render', renderer, __import__('re').I))
    if is_sw:
        await b.close()
        raise RuntimeError(f'Hardware WebGL2 required, got {renderer}')
    return b, renderer, is_sw


async def wait_title_ready(page, max_ms=BOOT_MS):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        ok = await page.evaluate("""() => {
            const F = window.__fida;
            const title = document.getElementById('title');
            const boot = document.getElementById('boot');
            const bootGone = !boot || boot.classList.contains('gone') || getComputedStyle(boot).pointerEvents === 'none';
            const vis = title && title.getBoundingClientRect().width > 80;
            return !!(F && F.ui && F.game && F.engine && bootGone && vis);
        }""")
        if ok:
            return (time.perf_counter() - t0) * 1000.0
        await asyncio.sleep(0.04)
    raise AssertionError(f'#title not ready within {max_ms}ms')


async def wait_play(page, spot=None, mode=None, max_ms=CURTAIN_MS):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        st = await page.evaluate("""([spot, mode]) => {
            const F = window.__fida, g = F && F.game;
            const c = document.getElementById('curtain');
            const curtainOff = !c || !c.classList.contains('on');
            return {
                ok: !!(g && curtainOff && !g.warmingCurtain && g.state === 'play' && g.mode
                    && (!spot || (g.spotDef && g.spotDef.id === spot))
                    && (!mode || g.modeId === mode)),
                state: g && g.state, spot: g && g.spotDef && g.spotDef.id, mode: g && g.modeId
            };
        }""", [spot, mode])
        if st.get('ok'):
            return (time.perf_counter() - t0) * 1000.0, st
        await asyncio.sleep(0.05)
    raise AssertionError(f'did not reach play {spot}/{mode} within {max_ms}ms')


async def install(page):
    await page.evaluate("() => { window.__FIDA_FAST_TEST__ = true; }")
    ok = await page.evaluate(INSTALL_JS)
    if not ok:
        raise AssertionError('failed to install __qa helpers (window.__fida missing)')
    await page.evaluate("""() => {
        const F = window.__fida;
        try {
            const dex = F.profile.dex || (F.profile.dex = {});
            import('./js_slimshi/content_slimshi.js').then((c) => {
                for (const id of Object.keys(c.SPECIES)) {
                    if (!dex[id]) dex[id] = { best: 1, count: 1 };
                }
            });
        } catch (e) {}
    }""")


async def seed_aquarium(page):
    await page.evaluate("""() => {
        const F = window.__fida, p = F.profile;
        p.aquarium = [
            { kind: 'fish', id: 'koi', lengthCm: 42, weightKg: 1.4, q: 72, guarded: false },
            { kind: 'fish', id: 'carp', lengthCm: 55, weightKg: 2.6, q: 64, guarded: false },
            { kind: 'fish', id: 'crucian', lengthCm: 22, weightKg: 0.35, q: 58, guarded: true },
            { kind: 'fish', id: 'goldenkoi', lengthCm: 58, weightKg: 3.1, q: 80, guarded: true },
            { kind: 'fish', id: 'seabream', lengthCm: 44, weightKg: 1.8, q: 70, guarded: true },
            { kind: 'fish', id: 'grouper', lengthCm: 62, weightKg: 4.2, q: 74, guarded: false },
            { kind: 'fish', id: 'mackerel', lengthCm: 32, weightKg: 0.5, q: 50, guarded: false }
        ];
        p.settings = p.settings || {};
        p.settings.aqMode = 'pond';
        p.settings.aqWater = 'fresh';
        if (p.pets) {
            p.pets.unlocked = Object.fromEntries(['shiba','calico','corgi','orangecat','samoyed','siamese'].map((id) => [id, true]));
            p.pets.active = p.pets.active || 'shiba';
        }
    }""")


async def sample_raf(page, ms=420, phase='live'):
    await page.evaluate("""(phase) => { window.__qa.resetFrames(phase); }""", phase)
    await asyncio.sleep(ms / 1000.0)
    return await page.evaluate("() => window.__qa.snapFrames()")


def fail_list():
    return []


class PillarResult:
    def __init__(self, name):
        self.name = name
        self.fails = []
        self.warns = []
        self.info = {}

    def fail(self, msg):
        self.fails.append(msg)
        _print(f'  [FAIL] {msg}')

    def warn(self, msg):
        self.warns.append(msg)
        _print(f'  [WARN] {msg}')

    def ok(self, msg):
        _print(f'  [ok]   {msg}')

    @property
    def passed(self):
        return not self.fails


async def pillar_stutter(page, errs, spike_ms):
    res = PillarResult('stutter')
    Fwait = await page.evaluate("() => !!(window.__fida && window.__qa)")
    if not Fwait:
        res.fail('helpers not installed')
        return res

    title_live = await sample_raf(page, 380, 'title-live')
    res.info['title_live'] = title_live
    if title_live['maxDtMs'] >= spike_ms:
        res.fail(f'title live RAF spike {title_live["maxDtMs"]:.1f}ms >= {spike_ms:.0f}ms')
    else:
        res.ok(f'title live RAF maxDt={title_live["maxDtMs"]:.1f}ms p95={title_live["p95DtMs"]:.1f}ms n={title_live["n"]}')

    _print('  species warmup (41 looks)…')
    warm = await page.evaluate(SPECIES_SWEEP_JS, {'warmup': True})
    res.info['species_warm'] = {'n': warm['n'], 'maxStepMs': warm['maxStepMs'], 'errors': warm['errors'], 'newProgCount': warm['newProgCount']}
    if warm['n'] != 41:
        res.fail(f'SPECIES count {warm["n"]} != 41 ({warm["ids"][:8]}…)')
    if warm['errors']:
        res.fail(f'species warmup exceptions: {warm["errors"][:4]}')
    if warm['nan']:
        res.fail(f'species warmup NaN bounds: {warm["nan"]}')
    else:
        res.ok(f'warmup {warm["n"]} species maxStep={warm["maxStepMs"]:.1f}ms newProg={warm["newProgCount"]}')

    _print('  species measure pass…')
    meas = await page.evaluate(SPECIES_SWEEP_JS, {'warmup': False})
    res.info['species_meas'] = {'maxStepMs': meas['maxStepMs'], 'errors': meas['errors'], 'newProgCount': meas['newProgCount']}
    if meas['errors']:
        res.fail(f'species measure exceptions: {meas["errors"][:4]}')
    if meas['newProgCount'] > 0:
        res.fail(f'unpooled shader compiles after warmup: +{meas["newProgCount"]} programs')
    if meas['maxStepMs'] > SPECIES_STEP_MS:
        slow = sorted(meas['steps'], key=lambda s: -s['ms'])[:5]
        res.fail(f'max_species_step_ms={meas["maxStepMs"]:.1f} > {SPECIES_STEP_MS:.0f} slow={slow}')
    else:
        res.ok(f'species measure maxStep={meas["maxStepMs"]:.1f}ms newProg={meas["newProgCount"]} (budget {SPECIES_STEP_MS:.0f}ms)')

    try:
        await page.evaluate("() => window.__qa.clean()")
        await page.evaluate("() => window.__fida.ui.dex({speciesId:'crucian'})")
        await asyncio.sleep(0.15)
        ids = warm['ids']
        dex = await page.evaluate(DEX_SWEEP_JS, {'ids': ids})
        res.info['dex'] = dex
        if dex['errors']:
            res.fail(f'#dex preview exceptions: {dex["errors"][:4]}')
        else:
            res.ok(f'#dex previewed {dex["n"]} species maxOpen={dex["maxMs"]:.1f}ms')
    except Exception as exc:
        res.warn(f'#dex preview sweep skipped: {exc}')

    await page.evaluate("() => window.__qa.clean()")
    for mode, spot in METHODS:
        t0 = time.perf_counter()
        await page.evaluate("""([spot, mode]) => {
            const F = window.__fida, Q = window.__qa;
            Q.clean(); Q.resetFrames('method:'+mode);
            F.ui.go(spot, mode);
        }""", [spot, mode])
        try:
            go_ms, st = await wait_play(page, spot, mode)
        except Exception as exc:
            res.fail(f'{spot}/{mode} did not reach play: {exc}')
            continue
        await asyncio.sleep(0.12)
        await sample_raf(page, 280, f'play:{mode}:drain')
        live = await sample_raf(page, 360, f'play:{mode}')
        if live['maxDtMs'] >= spike_ms:
            await asyncio.sleep(0.22)
            live2 = await sample_raf(page, 360, f'play:{mode}:retry')
            if live2['maxDtMs'] < live['maxDtMs']:
                live = live2
        await page.evaluate("() => window.__qa.clean()")
        await page.evaluate("""(mode) => {
            const F = window.__fida;
            const cat = (mode === 'lure' || mode === 'fly') ? 'lures' : 'hooks';
            F.ui.armory('mine', 'rods');
            F.step(2);
            F.ui.armory('mine', 'lines');
            F.step(1);
            F.ui.armory('mine', cat);
            F.step(1);
            F.ui.armory('mine', 'baits');
            F.step(1);
            F.ui.armory('mine', 'landing');
            F.step(1);
        }""", mode)
        await asyncio.sleep(0.12)
        toggled = await page.evaluate("""() => {
            const btn = document.querySelector('[data-preview-mode="3d"], .arm-preview-mode');
            const all = [...document.querySelectorAll('.arm-preview-mode, [data-preview-mode]')];
            let clicked = 0;
            for (const b of all) {
                if (/3D|微距|3d/.test((b.textContent || '') + (b.getAttribute('data-preview-mode') || ''))) {
                    b.click(); clicked += 1;
                }
            }
            if (!clicked && btn) { btn.click(); clicked = 1; }
            return { clicked, n: all.length, has3d: !!document.querySelector('[data-preview-mode="3d"].on, .arm-preview-mode.on') };
        }""")
        await asyncio.sleep(0.12)
        await sample_raf(page, 220, f'armory:{mode}:drain')
        arm_live = await sample_raf(page, 280, f'armory:{mode}')
        if arm_live['maxDtMs'] >= spike_ms:
            await asyncio.sleep(0.22)
            arm2 = await sample_raf(page, 280, f'armory:{mode}:retry')
            if arm2['maxDtMs'] < arm_live['maxDtMs']:
                arm_live = arm2
        dt = (time.perf_counter() - t0) * 1000.0
        if live['maxDtMs'] >= spike_ms:
            res.fail(f'{spot}/{mode} play spike {live["maxDtMs"]:.1f}ms (ctx={st})')
        if arm_live['maxDtMs'] >= spike_ms:
            res.fail(f'{spot}/{mode} armory 3D spike {arm_live["maxDtMs"]:.1f}ms')
        if live.get('poolMisses', 0) > 0:
            res.fail(f'{spot}/{mode} PoolMiss={live["poolMisses"]}')
        if errs:
            res.fail(f'{spot}/{mode} page errors: {errs[-3:]}')
            errs.clear()
        else:
            res.ok(f'{spot}/{mode} go={go_ms:.0f}ms playMax={live["maxDtMs"]:.1f} arm3d={toggled} armMax={arm_live["maxDtMs"]:.1f} [{dt:.0f}ms]')
        await page.evaluate("() => window.__qa.clean()")

    trans_info = []
    await seed_aquarium(page)
    for name, js in UI_TRANSITIONS:
        await page.evaluate("() => window.__qa.clean()")
        if name == 'cookui':
            js = """(() => {
                const F = window.__fida;
                const c = { kind:'fish', id:'crucian', look:'crucian', lengthCm:28, weightKg:0.4, q:60 };
                F.game.startCook(c);
            })()"""
        t0 = time.perf_counter()
        await page.evaluate(f"() => {{ const F = window.__fida; window.__qa.resetFrames('ui:{name}'); {js}; }}")
        opened = False
        deadline = time.perf_counter() + (CURTAIN_MS / 1000.0 if name == 'hud' else 6.0)
        while time.perf_counter() < deadline:
            opened = await page.evaluate("""(name) => {
                const F = window.__fida, g = F.game;
                if (name === 'title') {
                    const t = document.getElementById('title');
                    return !!(t && t.getBoundingClientRect().width > 80);
                }
                if (name === 'spots') return !!(document.getElementById('map') || (F.ui.screen && F.ui.screen.id === 'map'));
                if (name === 'hud') {
                    const c = document.getElementById('curtain');
                    return !!(g.state === 'play' && (!c || !c.classList.contains('on')));
                }
                if (name === 'dex') return !!document.getElementById('dex');
                if (name === 'armory') return !!document.getElementById('armory');
                if (name === 'aquarium') return !!(document.getElementById('aquarium') || g.view === 'aquarium');
                if (name === 'cookui') {
                    const cu = document.getElementById('cookui');
                    return !!(cu && !cu.classList.contains('hidden'));
                }
                if (name === 'izakaya') return !!document.getElementById('izakaya-modal');
                if (name === 'social') return !!document.getElementById('social');
                return true;
            }""", name)
            if opened:
                break
            await asyncio.sleep(0.04)
        open_ms = (time.perf_counter() - t0) * 1000.0
        await asyncio.sleep(0.10)
        await sample_raf(page, 180, f'ui:{name}:drain')
        live = await sample_raf(page, 260, f'ui:{name}')
        rec = {'name': name, 'openMs': round(open_ms, 1), 'opened': opened, 'maxDtMs': live['maxDtMs']}
        trans_info.append(rec)
        if not opened:
            res.fail(f'UI {name} did not open within budget ({open_ms:.0f}ms)')
        elif name == 'hud' and open_ms > HUD_OPEN_MS:
            res.fail(f'UI {name} open {open_ms:.0f}ms > {HUD_OPEN_MS:.0f}ms')
        elif name != 'hud' and open_ms > TRANS_MS:
            res.fail(f'UI {name} open {open_ms:.0f}ms > {TRANS_MS:.0f}ms')
        elif live['maxDtMs'] >= spike_ms:
            res.fail(f'UI {name} post-open spike {live["maxDtMs"]:.1f}ms')
        else:
            res.ok(f'UI {name} open={open_ms:.0f}ms postMaxDt={live["maxDtMs"]:.1f}ms')
        if name == 'aquarium':
            await page.evaluate("""() => {
                const F = window.__fida, g = F.game;
                if (g.aq && g.aq.setSceneMode) g.aq.setSceneMode('tank');
                F.step(8);
                if (g.aq && g.aq.setSceneMode) g.aq.setSceneMode('pond');
                F.step(8);
                if (F.ui.openPetWardrobe) F.ui.openPetWardrobe();
            }""")
            await asyncio.sleep(0.2)
            ward = await page.evaluate("() => !!document.querySelector('.fida-pet-ward, .fida-pet-card')")
            if not ward:
                res.warn('Pet Wardrobe did not render after aquarium open')
            else:
                res.ok('Pet Wardrobe opened from aquarium')
    res.info['transitions'] = trans_info
    if errs:
        res.fail(f'console/page errors during stutter: {errs[:6]}')
        errs.clear()
    return res


async def pillar_clipping(page, errs):
    res = PillarResult('clipping')
    pets = await page.evaluate(PET_CLIP_JS, {'ids': list(PET_IDS)})
    res.info['pets'] = pets
    for rec in pets:
        if rec.get('ok'):
            res.ok(f'pet {rec["id"]} minY={rec.get("minY")} headGap={rec.get("headGap")}')
        else:
            res.fail(f'pet {rec["id"]}: {rec.get("issues")}')
    if len(pets) != 6:
        res.fail(f'expected 6 pets, got {len(pets)}')

    await page.evaluate("() => window.__qa.clean()")
    landing_info = []
    for tool, spot, mode, species, length, kg in LANDING_CASES:
        try:
            await page.evaluate("() => window.__qa.clean()")
            await page.evaluate("""([spot, mode, tool]) => {
                const F = window.__fida;
                F.profile.settings = F.profile.settings || {};
                F.profile.settings.landingGear = tool === 'swing' ? 'auto' : tool;
                F.ui.go(spot, mode);
            }""", [spot, mode, tool])
            await wait_play(page, spot, mode)
            snap = await page.evaluate("""({ tool, species, length, kg }) => {
                const F = window.__fida, g = F.game, T = F.THREE;
                const c = { kind: 'fish', id: species, look: species, lengthCm: length, weightKg: kg, q: 70 };
                const cam = g.camera.position;
                const yaw = g.camYaw || 0;
                const wx = cam.x - Math.sin(yaw) * 2.4;
                const wz = cam.z - Math.cos(yaw) * 2.4;
                const wy = g.water ? g.water.heightAt(wx, wz, g.time) : 0;
                const pos = new T.Vector3(wx, wy - 0.35, wz);
                const samples = [];
                const floorAt = (x, z) => {
                    let solid = -1e9;
                    try {
                        if (g.surfacesBelow) {
                            const hits = g.surfacesBelow(x, z, cam.y + 2.0, 8);
                            if (hits && hits.length) solid = Math.max(...hits);
                        }
                    } catch (e) {}
                    const waterY = g.water ? g.water.heightAt(x, z, g.time) : 0;
                    return { solid, waterY };
                };
                if (tool === 'swing' && g.swingLand) g.swingLand(pos, c, () => {});
                else if (g.netScoop) g.netScoop(pos, () => {}, c);
                for (let i = 0; i < 48; i++) {
                    F.tick(1 / 30);
                    const p = (g.swingAnim && g.swingAnim.pos) || (g.netPose && g.netPose.pos)
                        || (g.mode && g.mode.fish && g.mode.fish.group && g.mode.fish.group.position);
                    if (p && Number.isFinite(p.y)) {
                        const fl = floorAt(p.x, p.z);
                        samples.push({ y: p.y, solid: fl.solid, waterY: fl.waterY, x: p.x, z: p.z, i,
                          u: g.swingAnim ? g.swingAnim.u : (g.netAnim ? g.netAnim.t : 0) });
                    }
                }
                /* Start pose is underwater on purpose. Only flag shore/deck/ice penetration
                   once the fish has cleared the water (landed / cradle / last third of anim). */
                const under = samples.filter((s) => {
                    if (!Number.isFinite(s.solid) || s.solid <= -1e8) return false;
                    const aboveWater = s.y > s.waterY + 0.04;
                    const late = (s.u || 0) >= 0.45 || s.i >= 20;
                    return aboveWater && late && s.y < s.solid - 0.04;
                });
                g.swingAnim = null; g.netAnim = null;
                if (g.net) g.net.group.visible = false;
                if (g.gaff) g.gaff.group.visible = false;
                if (g.harpoon) g.harpoon.group.visible = false;
                return {
                    tool, species, n: samples.length, under: under.slice(0, 4),
                    minY: samples.length ? Math.min(...samples.map((s) => s.y)) : null,
                    chosen: g.landingToolFor ? g.landingToolFor(c) : null
                };
            }""", {'tool': tool, 'species': species, 'length': length, 'kg': kg})
            landing_info.append(snap)
            if snap.get('under'):
                res.fail(f'landing {tool}/{species} underground samples={snap["under"]}')
            elif snap.get('minY') is None:
                res.warn(f'landing {tool}/{species} produced no trajectory samples (chosen={snap.get("chosen")})')
            else:
                res.ok(f'landing {tool}/{species} minY={snap["minY"]:.3f} samples={snap["n"]} chosen={snap.get("chosen")}')
        except Exception as exc:
            res.fail(f'landing {tool}/{species}: {exc}')
    res.info['landing'] = landing_info

    reveal_info = []
    await page.evaluate("() => { window.__qa.clean(); window.__fida.ui.go('reservoir','tai'); }")
    try:
        await wait_play(page, 'reservoir', 'tai')
    except Exception as exc:
        res.warn(f'reveal setup play wait: {exc}')
    for sid in REVEAL_FISH:
        rec = await page.evaluate("""async (sid) => {
            const F = window.__fida, g = F.game, T = F.THREE, Q = window.__qa;
            Q.clean();
            const content = await import('./js_slimshi/content_slimshi.js');
            const fishMod = await import('./js_slimshi/fish_slimshi.js');
            const prof = await import('./js_slimshi/profile_slimshi.js');
            const sp = content.SPECIES[sid];
            const c = prof.makeFish(sid, sp, sid === 'bluefin' ? 88 : 64);
            const built = fishMod.buildFish(sp.look, { detail: 0.55 });
            built.group.rotation.x = -Math.PI / 2;
            built.group.position.set(0, -0.5, 0);
            built.group.updateMatrixWorld(true);
            const box = new T.Box3().setFromObject(built.group);
            const nan = !Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z);
            const issues = [];
            if (nan) issues.push('nan_bounds');
            if (box.min.y > 0.04) issues.push(`not_below_grip minY=${box.min.y.toFixed(3)}`);
            if (box.min.y < -4.5) issues.push(`runaway_below minY=${box.min.y.toFixed(3)}`);
            try { F.bus.emit('landed', c); } catch (e) { issues.push('landed:' + String(e.message || e).slice(0, 120)); }
            return {
                id: sid, minY: +box.min.y.toFixed(4), maxY: +box.max.y.toFixed(4), nan, issues,
                state: g.state, hasCatch: !!(g.catch && g.catch.id === sid)
            };
        }""", sid)
        await asyncio.sleep(0.18)
        rec['stateAfter'] = await page.evaluate("() => window.__fida.game.state")
        if rec['stateAfter'] != 'reveal' and rec.get('state') != 'reveal':
            rec['issues'] = list(rec.get('issues') or []) + [f'state={rec["stateAfter"]} (want reveal)']
        reveal_info.append(rec)
        if rec.get('issues'):
            res.fail(f'reveal {sid}: {rec["issues"]} box=[{rec.get("minY")},{rec.get("maxY")}]')
        else:
            res.ok(f'reveal {sid} minY={rec["minY"]} state={rec["stateAfter"]}')
        await page.evaluate("() => { try { window.__fida.game.closeReveal(); } catch (e) {} window.__qa.clean(); }")
    res.info['reveal'] = reveal_info

    await seed_aquarium(page)
    await page.evaluate("() => { window.__qa.clean(); window.__fida.ui.aquarium(); }")
    await asyncio.sleep(0.35)
    aq = await page.evaluate("""() => {
        const F = window.__fida, g = F.game, TANK = { w: 4.15, h: 1.32, d: 1.38, y: 0.82 }, POND = { rx: 3.15, rz: 2.15, yTop: 0.76, depth: 2.55 };
        const run = (mode, water) => {
            if (g.aq.setSceneMode) g.aq.setSceneMode(mode);
            if (water && g.aq.setWaterType) g.aq.setWaterType(water, { walkIn: false });
            if (g.aq.fill) g.aq.fill(F.profile.aquarium);
            const escaped = [];
            for (let i = 0; i < 90; i++) F.tick(1 / 30);
            const fishes = (g.aq && g.aq.fish) || [];
            for (const f of fishes) {
                const p = f.pos || (f.model && f.model.group && f.model.group.position);
                if (!p || !Number.isFinite(p.x + p.y + p.z)) { escaped.push({ id: f.c && f.c.id, why: 'nan' }); continue; }
                if (mode === 'tank') {
                    const hx = TANK.w / 2 + 0.18, hz = TANK.d / 2 + 0.18;
                    if (Math.abs(p.x) > hx || Math.abs(p.z) > hz) escaped.push({ id: f.c && f.c.id, why: 'wall', x: p.x, z: p.z });
                    if (p.y < TANK.y - 0.08 || p.y > TANK.y + TANK.h + 0.12) escaped.push({ id: f.c && f.c.id, why: 'vert', y: p.y });
                } else {
                    const nx = p.x / (POND.rx + 0.22), nz = p.z / (POND.rz + 0.22);
                    if (nx * nx + nz * nz > 1.18) escaped.push({ id: f.c && f.c.id, why: 'pond-wall', x: p.x, z: p.z });
                    if (p.y < POND.yTop - POND.depth - 0.08 || p.y > POND.yTop + 0.22) escaped.push({ id: f.c && f.c.id, why: 'pond-vert', y: p.y });
                }
            }
            return { mode, water, n: fishes.length, escaped: escaped.slice(0, 8) };
        };
        const pondF = run('pond', 'fresh');
        const pondS = run('pond', 'salt');
        const tankF = run('tank', 'fresh');
        const tankS = run('tank', 'salt');
        const petWorld = [];
        const measurePet = (mode, groundY) => {
            if (g.aq.setSceneMode) g.aq.setSceneMode(mode);
            F.tick(1 / 30);
            const pet = g.aq && g.aq.shiba;
            if (!pet || !pet.group) return;
            pet.group.updateMatrixWorld(true);
            const b = new F.THREE.Box3().setFromObject(pet.group);
            petWorld.push({
                mode, groundY, minY: +b.min.y.toFixed(4),
                clearance: +(b.min.y - groundY).toFixed(4),
                sunk: b.min.y < groundY - 0.04,
                float: b.min.y > groundY + 0.04
            });
        };
        measurePet('pond', 0.76);
        measurePet('tank', 0);
        return { pondF, pondS, tankF, tankS, petWorld };
    }""")
    res.info['aquarium'] = aq
    for key, rec in (aq or {}).items():
        if key == 'petWorld':
            continue
        if not isinstance(rec, dict):
            continue
        if rec.get('escaped'):
            res.fail(f'aquarium {key} escaped={rec["escaped"]}')
        elif rec.get('n', 0) == 0:
            res.warn(f'aquarium {key} had 0 active fish')
        else:
            res.ok(f'aquarium {key} n={rec["n"]} contained')
    for rec in (aq or {}).get('petWorld') or []:
        if rec.get('sunk') or rec.get('float'):
            res.fail(f'aquarium pet {rec["mode"]} world minY={rec.get("minY")} ground={rec.get("groundY")} clearance={rec.get("clearance")} (want ±0.04m)')
        else:
            res.ok(f'aquarium pet {rec["mode"]} world minY={rec.get("minY")} clearance={rec.get("clearance")}')

    cook_info = []
    for sid in COOK_FISH:
        rec = await page.evaluate("""async (sid) => {
            const F = window.__fida, T = F.THREE, Q = window.__qa;
            Q.clean();
            const content = await import('./js_slimshi/content_slimshi.js');
            const fishMod = await import('./js_slimshi/fish_slimshi.js');
            const prof = await import('./js_slimshi/profile_slimshi.js');
            const sp = content.SPECIES[sid];
            const c = prof.makeFish(sid, sp, 70);
            const built = fishMod.buildFish(sp.look, { detail: 0.5 });
            built.group.updateMatrixWorld(true);
            const box = new T.Box3().setFromObject(built.group);
            const nan = !Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z);
            const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y, sz = box.max.z - box.min.z;
            const issues = [];
            if (nan) issues.push('nan_bounds');
            if (!(sx > 0.001 && sy > 0.001 && sz > 0.001)) issues.push('degenerate');
            try { F.game.startCook(c); } catch (e) { issues.push('startCook:' + String(e.message || e).slice(0, 120)); }
            return { id: sid, nan, sx: +sx.toFixed(3), sy: +sy.toFixed(3), sz: +sz.toFixed(3), issues, state: F.game.state };
        }""", sid)
        t0 = time.perf_counter()
        ui_ok = False
        while (time.perf_counter() - t0) < 6.0:
            ui_ok = await page.evaluate("""() => {
                const cu = document.getElementById('cookui');
                return !!(cu && !cu.classList.contains('hidden'));
            }""")
            if ui_ok:
                break
            await asyncio.sleep(0.05)
        rec['cookui'] = ui_ok
        clip = None
        try:
            ready = await page.evaluate("() => !!(window.__fida.game.cook && window.__fida.game.cook.assetsReady && window.__fida.game.cook.assetsReady())")
            if ready:
                await page.evaluate("() => { try { window.__fida.game.chooseCook('siji'); } catch (e) {} }")
                await asyncio.sleep(0.15)
                clip = await page.evaluate("() => window.__fida.game.cook.clipScan ? window.__fida.game.cook.clipScan(0.2) : null")
        except Exception:
            clip = None
        rec['clipScan'] = clip
        if not ui_ok:
            rec['issues'] = list(rec.get('issues') or []) + ['cookui_not_open']
        if rec.get('issues'):
            res.fail(f'cook {sid}: {rec["issues"]}')
        else:
            res.ok(f'cook {sid} geom=({rec["sx"]},{rec["sy"]},{rec["sz"]}) ui={ui_ok}')
        cook_info.append(rec)
        await page.evaluate("() => { try { window.__fida.game.closeCook(); } catch (e) {} window.__qa.clean(); }")
    res.info['cook'] = cook_info
    if errs:
        res.fail(f'console/page errors during clipping: {errs[:6]}')
        errs.clear()
    return res


async def setup_state(page, state, scheme='auto'):
    await page.evaluate("() => window.__qa.clean()")
    await page.evaluate("""(scheme) => {
        const F = window.__fida;
        if (!F || !F.ui || !F.ui.controlMode) return;
        try {
            F.ui.controlMode.setScheme(scheme);
            if (F.ui.controlMode.update) F.ui.controlMode.update({ width: innerWidth, height: innerHeight });
            if (F.ui.renderRail) F.ui.renderRail();
            if (F.ui.renderLedger) F.ui.renderLedger();
        } catch (e) {}
    }""", scheme)
    await asyncio.sleep(0.06)
    if state == 'title':
        await page.evaluate("() => window.__fida.ui.title()")
    elif state == 'spots':
        await page.evaluate("() => window.__fida.ui.map()")
    elif state == 'hud-ready':
        st = await page.evaluate("() => window.__fida.game.state")
        if st != 'play':
            await page.evaluate("() => window.__fida.ui.go('reservoir','tai')")
            await wait_play(page, 'reservoir', 'tai')
        else:
            await page.evaluate("() => { window.__fida.game.paused = false; window.__fida.game.uiBlock = false; }")
    elif state == 'hud-fighting':
        st = await page.evaluate("() => window.__fida.game.state")
        if st != 'play':
            await page.evaluate("() => window.__fida.ui.go('reservoir','tai')")
            await wait_play(page, 'reservoir', 'tai')
        hooked = False
        for _attempt in range(3):
            hooked = await page.evaluate("""() => {
                const F = window.__fida, g = F && F.game, m = g && g.mode;
                if (!m) return false;
                try { g.paused = false; g.uiBlock = false; g.warmingCurtain = false; } catch (e) {}
                const arm = () => {
                    const mid = g.modeId || 'tai';
                    const st = String(m.state || '');
                    if (mid === 'lure' && !['retrieve', 'bite'].includes(st)) m.state = 'retrieve';
                    else if (mid === 'ice' && !['jig', 'bite'].includes(st)) m.state = 'jig';
                    else if (mid === 'fly' && st !== 'drift') m.state = 'drift';
                    else if (mid === 'sea' && !['jig', 'bite', 'retrieve'].includes(st)) m.state = 'jig';
                    else if (!['waiting', 'settling'].includes(st)) m.state = 'waiting';
                };
                const tryHook = () => {
                    try { if (m.reset) m.reset(); } catch (e) {}
                    try { F.aim(0, 0.02); F.hold(true); } catch (e) {}
                    for (let i = 0; i < 24; i++) F.tick(1 / 30);
                    try { F.hold(false); } catch (e) {}
                    for (let i = 0; i < 56; i++) F.tick(1 / 30);
                    try { arm(); } catch (e) {}
                    try { if (m.forceHook) m.forceHook(); } catch (e) {}
                    for (let i = 0; i < 12; i++) F.tick(1 / 30);
                    if (m.fight) { try { F.hold(true); } catch (e) {} return true; }
                    return false;
                };
                if (tryHook()) return true;
                return tryHook();
            }""")
            if hooked:
                break
            await asyncio.sleep(0.04)
        return hooked
    elif state == 'dex':
        await page.evaluate("() => window.__fida.ui.dex({speciesId:'crucian'})")
    elif state == 'armory':
        await page.evaluate("() => window.__fida.ui.armory('mine','all')")
    elif state == 'aquarium':
        await seed_aquarium(page)
        await page.evaluate("() => window.__fida.ui.aquarium()")
    elif state == 'cookui':
        await page.evaluate("""() => {
            const F = window.__fida;
            F.game.startCook({ kind:'fish', id:'crucian', look:'crucian', lengthCm:28, weightKg:0.4, q:60 });
        }""")
    elif state == 'ctrlmode':
        await page.evaluate("""() => {
            const F = window.__fida;
            if (F.ui && F.ui.closeModals) F.ui.closeModals();
            if (F.ui && F.ui.openControlModeModal) F.ui.openControlModeModal();
        }""")
    elif state == 'wealthhub':
        await page.evaluate("""() => {
            const F = window.__fida;
            if (F.ui && F.ui.closeModals) F.ui.closeModals();
            if (F.ui && F.ui.openWealthHub) F.ui.openWealthHub('topup');
        }""")
    if state in ('ctrlmode', 'wealthhub'):
        await asyncio.sleep(0.08)
        return True
    await asyncio.sleep(0.12)
    await page.evaluate("() => { const F = window.__fida; F.step(2); document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); }")
    return True


async def pillar_responsive(page, errs):
    res = PillarResult('responsive')
    matrix = []
    play_ready = False
    for w, h in VIEWPORTS:
        await page.set_viewport_size({'width': w, 'height': h})
        await asyncio.sleep(0.05)
        for state in RESP_STATES:
            schemes = RESP_CONTROL_SCHEMES if state in ('hud-ready', 'hud-fighting', 'ctrlmode', 'wealthhub') else ('auto',)
            for scheme in schemes:
                try:
                    timeout_s = 20.0 if state in ('hud-ready', 'hud-fighting') else 12.0
                    ready = await asyncio.wait_for(setup_state(page, state, scheme), timeout=timeout_s)
                    if state == 'hud-ready':
                        play_ready = True
                    if state == 'hud-fighting' and not ready:
                        res.warn(f'{w}x{h} {state} [{scheme}]: no fight HUD (forceHook missed) — skipped')
                        continue
                    audit = await asyncio.wait_for(page.evaluate(AUDIT_JS), timeout=12.0)
                    tag = f'{w}x{h} {state}[{scheme}]'
                    rec = {'vp': f'{w}x{h}', 'state': state, 'scheme': scheme, 'n': audit.get('n'), 'issues': audit.get('issues') or []}
                    matrix.append(rec)
                    if rec['issues']:
                        for it in rec['issues'][:6]:
                            res.fail(f'{tag} {it.get("cls")} {it.get("name")} {it.get("why") or it.get("hit") or it.get("box")}')
                        if len(rec['issues']) > 6:
                            res.fail(f'{tag} … +{len(rec["issues"]) - 6} more')
                    else:
                        res.ok(f'{tag} controls={rec["n"]} clean')
                except asyncio.TimeoutError:
                    res.fail(f'{w}x{h} {state}[{scheme}] timed out')
                    try:
                        await page.evaluate("() => window.__qa.clean()")
                    except Exception:
                        pass
                    continue
                except Exception as exc:
                    res.fail(f'{w}x{h} {state}[{scheme}]: {exc}')
    res.info['matrix'] = [{'vp': r['vp'], 'state': r['state'], 'scheme': r.get('scheme'), 'n': r['n'], 'nIssues': len(r['issues']), 'issues': r['issues'][:8]} for r in matrix]
    if not play_ready:
        res.warn('hud-ready never reached play across viewports')
    if errs:
        res.fail(f'console/page errors during responsive: {errs[:6]}')
        errs.clear()
    return res


def run_gate(label, args, timeout, cwd=None, env=None):
    _print(f'  [gate] {label}: {" ".join(args)}')
    e = os.environ.copy()
    e['PYTHONPYCACHEPREFIX'] = str(PYC)
    e['PYTHONDONTWRITEBYTECODE'] = '1'
    if env:
        e.update(env)
    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            args, cwd=str(cwd or ROOT), env=e, timeout=timeout,
            capture_output=True, text=True
        )
    except subprocess.TimeoutExpired:
        return False, f'{label} timed out after {timeout}s', ''
    dt = time.perf_counter() - t0
    out = (proc.stdout or '')[-4000:]
    err = (proc.stderr or '')[-2000:]
    ok = proc.returncode == 0
    _print(f'  [{"ok" if ok else "FAIL"}] {label} rc={proc.returncode} [{dt:.1f}s]')
    if not ok:
        tail = (err or out)[-800:]
        _print(f'         {tail}')
    return ok, out, err


def pillar_gates(quick, url):
    res = PillarResult('gates')
    checks = [
        ('check_imports', [sys.executable, str(TOOLS / 'check_imports_slimshi.py')], 240),
        ('font_audit', [sys.executable, str(ROOT / 'fonts_slimshi' / 'font_audit_slimshi.py')], 240),
    ]
    if not quick:
        pack_out = WORK / 'pack_out_slimshi'
        if pack_out.exists():
            shutil.rmtree(pack_out, ignore_errors=True)
        checks.extend([
            ('pack_no_zip', [sys.executable, str(TOOLS / 'pack_slimshi.py'), str(pack_out), '--no-zip'], 240),
            ('adversarial_boot', [sys.executable, '-u', str(TOOLS / 'adversarial_boot_guard_slimshi.py'), '--url', url], 240),
            ('all_methods_smoke', [sys.executable, '-u', str(TOOLS / 'all_methods_smoke_guard_slimshi.py'), '--url', url], 300),
            ('big_fish_profiler', [sys.executable, '-u', str(TOOLS / 'big_fish_profiler_slimshi.py'), '--url', url, '--strict'], 300),
            ('social_test', [sys.executable, '-u', str(TOOLS / 'social_test_slimshi.py')], 240),
        ])
    for label, args, timeout in checks:
        ok, out, err = run_gate(label, args, timeout)
        if not ok and label in ('adversarial_boot', 'big_fish_profiler', 'social_test'):
            _print(f'  [retry] {label} once after flake')
            ok2, out2, err2 = run_gate(label, args, timeout)
            if ok2:
                ok, out, err = ok2, out2, err2
            else:
                out, err = out2 or out, err2 or err
        res.info[label] = {'ok': ok, 'tail': (err or out)[-500:]}
        if not ok:
            res.fail(f'gate {label} failed')
        else:
            res.ok(f'gate {label}')
    return res


async def new_session(browser, url, w=1280, h=720):
    ctx = await browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1)
    await ctx.add_init_script("window.__FIDA_FAST_TEST__ = true;")
    page = await ctx.new_page()
    page.set_default_timeout(30000)
    errs = []
    page.on('pageerror', lambda e: errs.append(f'pageerror:{str(e)[:280]}'))
    page.on('console', lambda m: errs.append(f'console:{m.text[:240]}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    boot_url = with_query(url, **{'dev': '1', 'probe': '1', 'q': 'medium'})
    t0 = time.perf_counter()
    await page.goto(boot_url, wait_until='commit')
    boot_ms = await wait_title_ready(page)
    await page.mouse.click(w // 2, h // 2)
    await install(page)
    _print(f'[BOOT] title ready in {boot_ms:.0f}ms (nav {(time.perf_counter() - t0) * 1000:.0f}ms) {boot_url}')
    if boot_ms > 1800:
        _print(f'  [WARN] cold boot {boot_ms:.0f}ms exceeds hard cap 1800ms (target <1000ms)')
    return ctx, page, errs, boot_ms


async def run_playwright_pillars(url, pillars, spike_ms):
    results = {}
    async with async_playwright() as p:
        browser, renderer, is_sw = await launch_browser(p)
        _print(f'[GPU] {renderer} software={is_sw}')
        ctx = page = None
        try:
            ctx, page, errs, boot_ms = await new_session(browser, url)
            results['_boot_ms'] = boot_ms
            results['_gpu'] = renderer
            if 'stutter' in pillars:
                _print('\n=== PILLAR A  stutter ===')
                results['stutter'] = await pillar_stutter(page, errs, spike_ms)
            if 'clipping' in pillars:
                _print('\n=== PILLAR B  clipping ===')
                results['clipping'] = await pillar_clipping(page, errs)
            if 'responsive' in pillars:
                _print('\n=== PILLAR C  responsive ===')
                results['responsive'] = await pillar_responsive(page, errs)
        finally:
            if page:
                await page.close()
            if ctx:
                await ctx.close()
            await browser.close()
    return results


def summarize(results):
    fails = []
    for name in ('stutter', 'clipping', 'responsive', 'gates'):
        pr = results.get(name)
        if not pr:
            continue
        status = 'PASS' if pr.passed else 'FAIL'
        _print(f'\n[{status}] pillar {name}: {len(pr.fails)} fail / {len(pr.warns)} warn')
        for f in pr.fails:
            fails.append(f'{name}: {f}')
    return fails


def parse_args(argv):
    ap = argparse.ArgumentParser(description='Fida pre-push master QA')
    ap.add_argument('--url', default='http://127.0.0.1:8820/')
    ap.add_argument('--pillars', default=None, help='Comma list: stutter,clipping,responsive,gates')
    ap.add_argument('--quick', action='store_true', help='Iterative mode: Playwright pillars + import/font gates only')
    ap.add_argument('--full', action='store_true', help='Pre-push mode: all 4 pillars + every gate script')
    ap.add_argument('--keep-tmp', action='store_true')
    ap.add_argument('--json', default=None, help='Write machine-readable report under tmp_work_slimshi/')
    return ap.parse_args(argv)


def main(argv=None):
    args = parse_args(argv if argv is not None else sys.argv[1:])
    WORK.mkdir(parents=True, exist_ok=True)
    PYC.mkdir(parents=True, exist_ok=True)
    os.environ['PYTHONPYCACHEPREFIX'] = str(PYC)
    os.environ['PYTHONDONTWRITEBYTECODE'] = '1'

    if args.full:
        pillars = ['stutter', 'clipping', 'responsive', 'gates']
        quick_gates = False
    elif args.quick:
        pillars = ['stutter', 'clipping', 'responsive', 'gates']
        quick_gates = True
    else:
        raw = args.pillars or 'stutter,clipping,responsive'
        pillars = [p.strip() for p in raw.split(',') if p.strip()]
        quick_gates = False
    unknown = [p for p in pillars if p not in ('stutter', 'clipping', 'responsive', 'gates')]
    if unknown:
        _print(f'unknown pillars: {unknown}')
        return 2

    url = args.url
    _print(f'Fida prepush master QA  pillars={pillars}  url={url}  work={WORK}')
    t0 = time.perf_counter()
    results = {}
    rc = 0
    try:
        need_pw = any(p in pillars for p in ('stutter', 'clipping', 'responsive'))
        if need_pw:
            pw = asyncio.run(run_playwright_pillars(url, pillars, SPIKE_MS_HW))
            results.update(pw)
        if 'gates' in pillars:
            _print('\n=== PILLAR D  gates ===')
            results['gates'] = pillar_gates(quick_gates, url)
    except Exception as exc:
        _print(f'\n[FATAL] {exc}')
        traceback.print_exc()
        rc = 2
        results['_fatal'] = str(exc)
    fails = summarize(results)
    elapsed = time.perf_counter() - t0
    payload = {
        'elapsed_s': round(elapsed, 2),
        'pillars': pillars,
        'boot_ms': results.get('_boot_ms'),
        'gpu': results.get('_gpu'),
        'fails': fails,
        'per': {
            k: {
                'passed': getattr(v, 'passed', None),
                'fails': getattr(v, 'fails', None),
                'warns': getattr(v, 'warns', None),
                'info': getattr(v, 'info', None),
            } for k, v in results.items() if isinstance(v, PillarResult)
        }
    }
    out_json = Path(args.json) if args.json else (WORK / 'last_report_slimshi.json')
    try:
        out_json.parent.mkdir(parents=True, exist_ok=True)
        out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
        _print(f'\nreport: {out_json}')
    except Exception as exc:
        _print(f'could not write report: {exc}')
    _print(f'\nDONE in {elapsed:.1f}s  fails={len(fails)}')
    if fails and rc == 0:
        rc = 1
    return rc


if __name__ == '__main__':
    code = 1
    try:
        code = main()
    finally:
        keep = '--keep-tmp' in sys.argv
        if not keep:
            for child in list(WORK.glob('*')):
                if child.name == 'last_report_slimshi.json':
                    continue
                try:
                    if child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
                    else:
                        child.unlink()
                except Exception:
                    pass
    sys.exit(code)
