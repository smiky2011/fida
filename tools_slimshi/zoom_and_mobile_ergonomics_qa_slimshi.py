#!/usr/bin/env python3
"""SW v24 Browser-Zoom CanvasScaler + collapsible HUD + mobile ergonomics QA.

Tests CSS viewports that mimic 1440×900 at 67–175% browser zoom, live
document.documentElement.style.zoom + CDP Emulation.setPageScaleFactor,
mobile portrait/landscape/foldable, HUD overlap, open-water clear ratio,
and collapse↔expand round-trips. Captures four showcase PNGs.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import sys
import time
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / 'tmp_work_slimshi'
SHOT_DIR = WORK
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
CURTAIN_MS = 20000
CLEAR_MIN = 0.65
MOBILE_CLEAR_MIN = 0.70
HUD_PODS = ('#tl', '#fishbar', '#ledger', '#metabar', '#rail', '#bc', '#sonar')

ZOOM_LEVELS = (0.67, 0.80, 1.00, 1.25, 1.50, 1.75)
# 1440×900 CSS pixels divided by each zoom → equivalent layout viewport
ZOOMED_DESKTOP = (
    (2149, 1343, 0.67),
    (1800, 1125, 0.80),
    (1440, 900, 1.00),
    (1152, 720, 1.25),
    (960, 600, 1.50),
    (822, 514, 1.75),
)
MOBILE_PORTRAIT = ((360, 640), (390, 844))
MOBILE_LANDSCAPE = ((667, 375), (844, 390))
FOLDABLE = ((360, 800), (768, 884))

MEASURE_JS = r"""
(ids) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const vv = window.visualViewport;
  const vis = [];
  const skip = (el) => {
    if (!el || !el.isConnected) return true;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    if (parseFloat(cs.opacity || '1') < 0.05) return true;
    if (el.classList.contains('hidden')) return true;
    return false;
  };
  for (const id of ids) {
    const el = document.querySelector(id);
    if (skip(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    vis.push({
      id, x: r.left, y: r.top, r: r.right, b: r.bottom,
      w: r.width, h: r.height,
      cls: el.className || ''
    });
  }
  const overlap = [];
  for (let i = 0; i < vis.length; i++) {
    for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j];
      const ox = Math.min(a.r, b.r) - Math.max(a.x, b.x);
      const oy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
      if (ox > 1.5 && oy > 1.5) {
        overlap.push({ a: a.id, b: b.id, ox: +ox.toFixed(1), oy: +oy.toFixed(1) });
      }
    }
  }
  const area = (box) => Math.max(0, box.r - box.x) * Math.max(0, box.b - box.y);
  const boxes = vis.map((p) => ({ x: p.x, y: p.y, r: p.r, b: p.b }));
  let union = 0;
  const sample = 28;
  const hit = new Array(sample * sample).fill(0);
  for (let iy = 0; iy < sample; iy++) {
    for (let ix = 0; ix < sample; ix++) {
      const px = (ix + 0.5) / sample * vw;
      const py = (iy + 0.5) / sample * vh;
      for (const p of vis) {
        if (px >= p.x && px < p.r && py >= p.y && py < p.b) { hit[iy * sample + ix] = 1; break; }
      }
    }
  }
  const covered = hit.reduce((s, v) => s + v, 0) / hit.length;
  const hud = window.__fida && document.getElementById('hud');
  return {
    vw, vh,
    vvW: vv ? vv.width : vw,
    vvH: vv ? vv.height : vh,
    zoomCss: document.documentElement.style.zoom || '',
    hudScale: hud ? getComputedStyle(hud).getPropertyValue('--fida-hud-scale').trim() : '',
    pods: vis,
    overlap,
    covered,
    clear: +(1 - covered).toFixed(4),
    unionApprox: vis.reduce((s, p) => s + area(p), 0),
    zen: !!(hud && hud.classList.contains('hud-zen')),
    tlFolded: !!(document.getElementById('tl') && document.getElementById('tl').classList.contains('tl-folded')),
    railClosed: !!(document.getElementById('rail') && document.getElementById('rail').classList.contains('rail-drawer-closed')),
    cruiseFolded: !!(document.getElementById('fishbar') && document.getElementById('fishbar').classList.contains('cruise-folded')),
    sonarMin: !!(document.getElementById('sonar') && document.getElementById('sonar').classList.contains('pod-minimized'))
  };
}
"""


def with_query(url, **kv):
    base = url.strip()
    if not base.endswith('/') and '?' not in base:
        base += '/'
    joiner = '&' if '?' in base else '?'
    return base + joiner + '&'.join(f'{k}={v}' for k, v in kv.items())


async def launch_browser(p):
    b = await p.chromium.launch(channel='chrome', args=HARDWARE_ARGS)
    pg = await b.new_page()
    try:
        ok = await pg.evaluate("""() => {
            const gl = document.createElement('canvas').getContext('webgl2');
            if (!gl) return false;
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            const renderer = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
            return !/SwiftShader|llvmpipe|Software|Basic Render/i.test(renderer);
        }""")
    finally:
        await pg.close()
    if not ok:
        await b.close()
        raise RuntimeError('Chrome launched but did not expose hardware WebGL2')
    return b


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


async def wait_play(page, spot='reservoir', mode='tai', max_ms=CURTAIN_MS):
    t0 = time.perf_counter()
    last = None
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        last = await page.evaluate("""(args) => {
            const spot = args.spot, mode = args.mode;
            const F = window.__fida, g = F && F.game;
            const c = document.getElementById('curtain');
            const playOk = !!(g && g.state === 'play' && g.mode
                && (!spot || (g.spotDef && g.spotDef.id === spot))
                && (!mode || g.modeId === mode));
            if (playOk) {
              g.warmingCurtain = false;
              g.paused = false;
              g.uiBlock = false;
              if (c) {
                c.classList.remove('on');
                c.style.display = 'none';
                c.style.pointerEvents = 'none';
              }
            }
            const curtainOff = !c || !c.classList.contains('on') || c.style.display === 'none';
            const ok = !!(playOk && curtainOff && !g.warmingCurtain);
            return {
                ok, state: g && g.state, spot: g && g.spotDef && g.spotDef.id, mode: g && g.modeId,
                modeState: g && g.mode && g.mode.state, curtainOn: !!(c && c.classList.contains('on')),
                warming: !!(g && g.warmingCurtain), hasGo: !!(F && F.ui && typeof F.ui.go === 'function'),
                playOk
            };
        }""", {'spot': spot, 'mode': mode})
        if last and last.get('ok'):
            return (time.perf_counter() - t0) * 1000.0
        await asyncio.sleep(0.05)
    raise AssertionError(f'did not reach play {spot}/{mode} within {max_ms}ms last={last}')


async def settle(page, ms=280):
    await page.evaluate("""async (ms) => {
        const F = window.__fida;
        if (F && F.game) { F.game.paused = false; F.game.uiBlock = false; }
        const t0 = performance.now();
        while (performance.now() - t0 < ms) await new Promise((r) => requestAnimationFrame(r));
    }""", ms)


async def go_ready(page, spot='reservoir', mode='tai'):
    info = await page.evaluate("""([spot, mode]) => {
        const F = window.__fida;
        if (!F || !F.ui || typeof F.ui.go !== 'function') return { ok: false, why: 'no-ui-go' };
        document.querySelectorAll('.modal').forEach((el) => el.remove());
        F.ui.modalOpen = false;
        F.game.uiBlock = false; F.game.paused = false;
        try { if (window.__fidaPhotoStudio && window.__fidaPhotoStudio.close) window.__fidaPhotoStudio.close(); } catch (e) {}
        try {
            for (const m of ['tai', 'lure', 'sea', 'fly', 'ice', 'raid']) {
                F.profile.tutorial[m] = true;
            }
        } catch (e) {}
        try { F.ui.go(spot, mode); return { ok: true }; }
        catch (e) { return { ok: false, why: String(e && e.stack || e) }; }
    }""", [spot, mode])
    if not info or not info.get('ok'):
        raise AssertionError(f'ui.go({spot},{mode}) failed: {info}')
    await wait_play(page, spot, mode)
    await settle(page, 360)


async def measure(page):
    return await page.evaluate(MEASURE_JS, list(HUD_PODS))


def fail_clear(tag, m, need):
    if m['clear'] + 1e-6 < need:
        return f'{tag} open-water clear {m["clear"]:.1%} < {need:.0%} (covered {m["covered"]:.1%} pods={[p["id"] for p in m["pods"]]})'
    return None


def fail_overlap(tag, m):
    if m['overlap']:
        bits = ', '.join(f'{o["a"]}∩{o["b"]} {o["ox"]}×{o["oy"]}' for o in m['overlap'][:6])
        return f'{tag} HUD overlap: {bits}'
    return None


async def click_sel(page, sel):
    loc = page.locator(sel).first
    if await loc.count() == 0:
        return False
    try:
        await loc.click(timeout=1800, force=True)
        return True
    except Exception:
        handle = await page.query_selector(sel)
        if not handle:
            return False
        await handle.evaluate("el => el.click()")
        return True


async def roundtrip_folds(page, include_sonar=False):
    fails = []
    await page.evaluate("""() => {
        const F = window.__fida, hp = F && F.ui && F.ui.hudPods;
        if (hp && hp.setZen) hp.setZen(false);
        if (F && F.profile && F.profile.settings) F.profile.settings.hudFold = {};
        try { document.activeElement && document.activeElement.blur(); } catch (e) {}
    }""")
    await settle(page, 220)

    async def snap_cls():
        return await page.evaluate("""() => ({
            tl: document.getElementById('tl').classList.contains('tl-folded'),
            rail: document.getElementById('rail').classList.contains('rail-drawer-closed'),
            cruise: document.getElementById('fishbar').classList.contains('cruise-folded'),
            sonar: document.getElementById('sonar').classList.contains('pod-minimized'),
            zen: document.getElementById('hud').classList.contains('hud-zen')
        })""")

    async def js_click(sel):
        return await page.evaluate("""(sel) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            el.click();
            return true;
        }""", sel)

    before = await snap_cls()

    if not await js_click('#tl .tl-fold-btn, #tl .hud-fold-btn'):
        fails.append('tl fold button missing')
    else:
        await settle(page, 200)
        mid = await snap_cls()
        if mid['tl'] == before['tl']:
            fails.append('tl fold did not toggle')
        if not await js_click('#tl .tl-fold-btn, #tl .hud-fold-btn'):
            fails.append('tl fold button missing on expand')
        await settle(page, 200)
        after = await snap_cls()
        if after['tl'] != before['tl']:
            fails.append('tl fold round-trip did not restore')

    if not await js_click('#rail [data-act="drawer-toggle"]'):
        fails.append('rail drawer toggle missing')
    else:
        await settle(page, 200)
        mid = await snap_cls()
        if mid['rail'] == before['rail']:
            fails.append('rail drawer did not toggle')
        if not await js_click('#rail [data-act="drawer-toggle"]'):
            fails.append('rail drawer toggle missing on expand')
        await settle(page, 200)
        after = await snap_cls()
        if after['rail'] != before['rail']:
            fails.append('rail drawer round-trip did not restore')

    cruise_vis = await page.evaluate("""() => {
        const el = document.querySelector('#fishbar .hud-cruise-summary');
        if (!el) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && !el.classList.contains('hidden');
    }""")
    if cruise_vis:
        await js_click('#fishbar .hud-cruise-summary')
        await settle(page, 200)
        mid = await snap_cls()
        if mid['cruise'] == before['cruise']:
            fails.append('cruise summary pill did not toggle')
        await js_click('#fishbar .hud-cruise-summary')
        await settle(page, 200)
        after = await snap_cls()
        if after['cruise'] != before['cruise']:
            fails.append('cruise summary round-trip did not restore')
    else:
        toggled = await page.evaluate("""() => {
            const hp = window.__fida.ui.hudPods;
            const ctx = {W: innerWidth, H: innerHeight, playing: true, fighting: false};
            const a = hp.isFolded('cruise', ctx);
            hp.toggleFold('cruise', ctx);
            const b = hp.isFolded('cruise', ctx);
            hp.toggleFold('cruise', ctx);
            const c = hp.isFolded('cruise', ctx);
            return {a, b, c};
        }""")
        if toggled['a'] == toggled['b'] or toggled['a'] != toggled['c']:
            fails.append(f'cruise API round-trip failed {toggled}')

    if include_sonar:
        sonar_ok = await page.evaluate("""() => {
            const el = document.getElementById('sonar');
            return !!(el && !el.classList.contains('hidden'));
        }""")
        if sonar_ok:
            if not await js_click('#sonar .hud-pod-mini'):
                fails.append('sonar minimize button missing')
            else:
                await settle(page, 200)
                mid = await snap_cls()
                if not mid['sonar']:
                    fails.append('sonar did not minimize')
                if not await js_click('#sonar .hud-pod-mini'):
                    fails.append('sonar expand button missing')
                await settle(page, 200)
                after = await snap_cls()
                if after['sonar']:
                    fails.append('sonar minimize round-trip did not restore')
        else:
            fails.append('sonar not visible in sea mode')

    await page.evaluate("""() => {
        try { document.activeElement && document.activeElement.blur(); } catch (e) {}
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
    }""")
    await settle(page, 220)
    zen_on = await page.evaluate("() => document.getElementById('hud').classList.contains('hud-zen')")
    if not zen_on:
        fails.append('[Tab] did not enter Zen HUD')
    else:
        clicked = await js_click('#metabar [data-act="zenhud"]')
        if not clicked:
            await page.evaluate("""() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
            }""")
        await settle(page, 220)
        zen_off = await page.evaluate("() => document.getElementById('hud').classList.contains('hud-zen')")
        if zen_off:
            fails.append('Zen HUD round-trip did not restore (Tab / 净屏)')
    return fails


async def reset_hud_chrome(page):
    await page.evaluate("""() => {
        const F = window.__fida, hp = F && F.ui && F.ui.hudPods;
        document.querySelectorAll('.modal').forEach((el) => el.remove());
        if (F && F.ui) F.ui.modalOpen = false;
        if (F && F.game) { F.game.paused = false; F.game.uiBlock = false; F.game.warmingCurtain = false; }
        const c = document.getElementById('curtain');
        if (c) { c.classList.remove('on'); c.style.display = 'none'; c.style.pointerEvents = 'none'; }
        if (hp) {
          hp.setZen(false);
          F.profile.settings.hudFold = {};
        }
        try { if (window.__fidaPhotoStudio && window.__fidaPhotoStudio.close) window.__fidaPhotoStudio.close(); } catch (e) {}
    }""")
    await settle(page, 220)


async def set_viewport(page, w, h):
    await page.set_viewport_size({'width': int(w), 'height': int(h)})
    await page.evaluate("""() => {
        document.documentElement.style.zoom = '';
        if (window.__fida && window.__fida.engine && window.__fida.engine.resize) window.__fida.engine.resize();
        const c = document.getElementById('curtain');
        if (c) c.classList.remove('on');
        if (window.__fida && window.__fida.game) {
          window.__fida.game.warmingCurtain = false;
          window.__fida.game.paused = false;
          window.__fida.game.uiBlock = false;
        }
    }""")
    await settle(page, 260)


async def apply_css_zoom(page, factor):
    await page.evaluate("""(z) => {
        document.documentElement.style.zoom = String(z);
        if (window.__fida && window.__fida.engine && window.__fida.engine.resize) window.__fida.engine.resize();
    }""", factor)
    await settle(page, 280)


async def apply_cdp_scale(page, factor):
    client = await page.context.new_cdp_session(page)
    await client.send('Emulation.setPageScaleFactor', {'pageScaleFactor': float(factor)})
    await page.evaluate("""() => {
        if (window.__fida && window.__fida.engine && window.__fida.engine.resize) window.__fida.engine.resize();
    }""")
    await settle(page, 280)
    return client


async def clear_cdp_scale(page, client):
    try:
        await client.send('Emulation.setPageScaleFactor', {'pageScaleFactor': 1})
    except Exception:
        pass
    await page.evaluate("""() => {
        document.documentElement.style.zoom = '';
        if (window.__fida && window.__fida.engine && window.__fida.engine.resize) window.__fida.engine.resize();
    }""")
    await settle(page, 160)


async def capture_showcases(page, fails):
    SHOT_DIR.mkdir(parents=True, exist_ok=True)

    await set_viewport(page, 960, 600)
    await go_ready(page, 'reservoir', 'tai')
    await settle(page, 500)
    p1 = SHOT_DIR / 'n2_w3c_hud_collapsible_clean_slimshi.png'
    await page.screenshot(path=str(p1), full_page=False)
    m = await measure(page)
    f = fail_overlap('showcase 960x600', m) or fail_clear('showcase 960x600', m, CLEAR_MIN)
    if f:
        fails.append(f)

    await set_viewport(page, 390, 844)
    await go_ready(page, 'reservoir', 'tai')
    await settle(page, 500)
    p2 = SHOT_DIR / 'n2_w3c_mobile_ergonomic_slimshi.png'
    await page.screenshot(path=str(p2), full_page=False)
    m = await measure(page)
    f = fail_overlap('showcase 390x844', m) or fail_clear('showcase 390x844', m, MOBILE_CLEAR_MIN)
    if f:
        fails.append(f)

    await set_viewport(page, 1440, 900)
    await go_ready(page, 'reservoir', 'lure')
    await page.evaluate("""() => {
        const F = window.__fida, p = F.profile;
        p.lureSkins = { noctilucent_jade: true, redhead_pearl: true, electro_gold: true, firetiger: true };
        p.activeLureSkin = p.activeLureSkin || {};
        const id = p.lure || 'minnow';
        p.activeLureSkin[id] = 'electro_gold';
        p.coins = Math.max(p.coins || 0, 99999);
        F.ui.armory('mine', 'lures');
    }""")
    await page.wait_for_selector('#armory', timeout=8000)
    await settle(page, 700)
    lure_card = page.locator('#armory .arm-gear-card').first
    if await lure_card.count():
        await lure_card.click(force=True)
        await settle(page, 500)
    spin = page.locator('#armory [data-preview-mode="3d"], #armory .arm-preview-mode').nth(1)
    if await spin.count():
        await spin.click(force=True)
        await settle(page, 900)
    else:
        await page.evaluate("""() => {
            const b = document.querySelector('#armory [data-preview-mode="3d"]');
            if (b) b.click();
        }""")
        await settle(page, 900)
    gold = page.locator('#armory .arm-cw-swatch.gold, #armory [data-colorway="electro_gold"]').first
    if await gold.count():
        await gold.click(force=True)
        await settle(page, 500)
    swatch_n = await page.evaluate("() => document.querySelectorAll('#armory .arm-cw-swatch, #armory [data-colorway]').length")
    banner = await page.evaluate("() => !!document.querySelector('#armory .fida-forecast-banner, #armory .arm-banner-slot')")
    if swatch_n < 5:
        fails.append(f'armory colorway swatches {swatch_n} < 5')
    if not banner:
        fails.append('armory bite forecast banner missing')
    p3 = SHOT_DIR / 'n2_w3d_lure_atelier_slimshi.png'
    await page.screenshot(path=str(p3), full_page=False)

    await page.evaluate("""() => {
        document.querySelectorAll('.modal').forEach((el) => el.remove());
        const F = window.__fida;
        F.ui.modalOpen = false;
    }""")
    await go_ready(page, 'reservoir', 'tai')
    await page.evaluate("""() => {
        const F = window.__fida;
        F.ui.openPhotoMode({ source: 'swim', catchItem: {
            kind: 'fish', id: 'blackcarp', weightKg: 18.6, lengthCm: 96.2, q: 91
        }});
    }""")
    await page.wait_for_function("() => !!(window.__fidaPhotoStudio && window.__fidaPhotoStudio.capturePoster)", timeout=8000)
    data_url = await page.evaluate("""() => window.__fidaPhotoStudio.capturePoster({ download: false })""")
    if not (isinstance(data_url, str) and data_url.startswith('data:image/png')):
        fails.append('share poster capturePoster did not return a PNG data URL')
    else:
        raw = data_url.split(',', 1)[1]
        blob = base64.b64decode(raw)
        p4 = SHOT_DIR / 'n2_w4a_share_poster_slimshi.png'
        p4.write_bytes(blob)
        # Verify 1080×1620 via Playwright PNG header
        if blob[0:8] != b'\x89PNG\r\n\x1a\n':
            fails.append('share poster is not a PNG')
        else:
            w = int.from_bytes(blob[16:20], 'big')
            h = int.from_bytes(blob[20:24], 'big')
            if w != 1080 or h != 1620:
                fails.append(f'share poster size {w}×{h} != 1080×1620')
    await page.evaluate("""() => {
        try { window.__fidaPhotoStudio && window.__fidaPhotoStudio.close(); } catch (e) {}
    }""")
    return [
        SHOT_DIR / 'n2_w3c_hud_collapsible_clean_slimshi.png',
        SHOT_DIR / 'n2_w3c_mobile_ergonomic_slimshi.png',
        SHOT_DIR / 'n2_w3d_lure_atelier_slimshi.png',
        SHOT_DIR / 'n2_w4a_share_poster_slimshi.png',
    ]


async def run(url):
    fails = []
    report = {'cases': [], 'fails': []}
    async with async_playwright() as p:
        browser = await launch_browser(p)
        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        await ctx.add_init_script("window.__FIDA_FAST_TEST__ = true;")
        page = await ctx.new_page()
        page.set_default_timeout(30000)
        try:
            boot_url = with_query(url, **{'dev': '1', 'probe': '1', 'q': 'medium'})
            await page.goto(boot_url, wait_until='commit')
            boot_ms = await wait_title_ready(page)
            print(f'[BOOT] title ready in {boot_ms:.0f}ms {boot_url}', flush=True)
            await page.evaluate("() => { window.__FIDA_FAST_TEST__ = true; }")
            await asyncio.sleep(0.12)
            await go_ready(page, 'reservoir', 'tai')

            async def check_case(tag, need=CLEAR_MIN, sonar=False):
                await reset_hud_chrome(page)
                m = await measure(page)
                report['cases'].append({'tag': tag, **{k: m[k] for k in ('vw', 'vh', 'clear', 'hudScale', 'overlap', 'tlFolded', 'railClosed', 'cruiseFolded')}})
                print(f'  [{tag}] {m["vw"]}x{m["vh"]} clear={m["clear"]:.1%} scale={m["hudScale"]} overlap={len(m["overlap"])} tl={int(m["tlFolded"])} rail={int(m["railClosed"])} cruise={int(m["cruiseFolded"])}', flush=True)
                f1 = fail_clear(tag, m, need)
                f2 = fail_overlap(tag, m)
                if f1:
                    fails.append(f1)
                if f2:
                    fails.append(f2)
                rt = await roundtrip_folds(page, include_sonar=sonar)
                for x in rt:
                    fails.append(f'{tag} {x}')
                await reset_hud_chrome(page)

            for w, h, z in ZOOMED_DESKTOP:
                await set_viewport(page, w, h)
                await check_case(f'css-zoom-eq {z:.2f}={w}x{h}')

            for w, h in MOBILE_PORTRAIT:
                await set_viewport(page, w, h)
                await check_case(f'mobile-portrait {w}x{h}', need=MOBILE_CLEAR_MIN)

            for w, h in MOBILE_LANDSCAPE:
                await set_viewport(page, w, h)
                await check_case(f'mobile-landscape {w}x{h}')

            for w, h in FOLDABLE:
                await set_viewport(page, w, h)
                await check_case(f'foldable {w}x{h}', need=MOBILE_CLEAR_MIN if h > w else CLEAR_MIN)

            await set_viewport(page, 1440, 900)
            await go_ready(page, 'reservoir', 'tai')
            for z in ZOOM_LEVELS:
                await apply_css_zoom(page, z)
                m = await measure(page)
                tag = f'doc.zoom {z:.2f}'
                report['cases'].append({'tag': tag, 'clear': m['clear'], 'overlap': m['overlap'], 'vw': m['vw'], 'vh': m['vh']})
                print(f'  [{tag}] layout {m["vw"]}x{m["vh"]} vv={m["vvW"]}x{m["vvH"]} clear={m["clear"]:.1%} overlap={len(m["overlap"])}', flush=True)
                f1 = fail_clear(tag, m, CLEAR_MIN)
                f2 = fail_overlap(tag, m)
                if f1:
                    fails.append(f1)
                if f2:
                    fails.append(f2)
            await apply_css_zoom(page, 1)

            for z in ZOOM_LEVELS:
                client = await apply_cdp_scale(page, z)
                m = await measure(page)
                tag = f'cdp.scale {z:.2f}'
                report['cases'].append({'tag': tag, 'clear': m['clear'], 'overlap': m['overlap'], 'vw': m['vw'], 'vh': m['vh']})
                print(f'  [{tag}] layout {m["vw"]}x{m["vh"]} vv={m["vvW"]}x{m["vvH"]} clear={m["clear"]:.1%} overlap={len(m["overlap"])}', flush=True)
                f1 = fail_clear(tag, m, CLEAR_MIN)
                f2 = fail_overlap(tag, m)
                if f1:
                    fails.append(f1)
                if f2:
                    fails.append(f2)
                await clear_cdp_scale(page, client)

            await set_viewport(page, 1280, 720)
            await go_ready(page, 'harbor', 'sea')
            await check_case('sea-sonar 1280x720', sonar=True)

            await go_ready(page, 'reservoir', 'tai')
            shots = await capture_showcases(page, fails)
            report['shots'] = [str(p) for p in shots]
            print('[SHOTS] ' + ', '.join(p.name for p in shots), flush=True)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    report['fails'] = fails
    report['ok'] = not fails
    (WORK / 'gate_v24_slimshi').mkdir(parents=True, exist_ok=True)
    (WORK / 'gate_v24_slimshi' / 'zoom_qa_report_slimshi.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    if fails:
        print(f'\nFAIL {len(fails)}', flush=True)
        for f in fails:
            print(f'  - {f}', flush=True)
        return 1
    print(f'\nPASS cases={len(report["cases"])} fails=0', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8835/')
    args = ap.parse_args()
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    rc = asyncio.run(run(args.url))
    sys.exit(rc)


if __name__ == '__main__':
    main()
