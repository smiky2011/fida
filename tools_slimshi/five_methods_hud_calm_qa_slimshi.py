#!/usr/bin/env python3
"""SW v27 Five-methods calm perimeter HUD QA.

Asserts static docking (maxDriftPx <= 0.5), unobstructed central sightline on
desktop/landscape, open-water ratio >= 82% at 1440x900, harmonized HUD fonts
(maxFs/minFs <= 1.70), and zero pairwise HUD overlap across 5 methods x 4
viewports. Saves 5 showcase PNGs under fida/tmp_work_slimshi/.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / 'tmp_work_slimshi'
SHOT_DIR = WORK
REPORT_DIR = WORK / 'w27_calm_hud_slimshi'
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
HUD_PODS = ('#tl', '#fishbar', '#ledger', '#metabar', '#rail', '#bc', '#inset', '#sonar', '#flasher')
METHODS = (
    ('tai', 'reservoir', 'n3_wd2_tai_calm_hud_slimshi.png'),
    ('lure', 'reservoir', 'n3_wd2_lure_calm_hud_slimshi.png'),
    ('sea', 'harbor', 'n3_wd2_sea_sonar_perimeter_slimshi.png'),
    ('fly', 'stream', 'n3_wd2_fly_calm_hud_slimshi.png'),
    ('ice', 'ice', 'n3_wd2_ice_flasher_perimeter_slimshi.png'),
)
VIEWPORTS = (
    (1440, 900, 'desktop'),
    (1152, 720, 'zoom125'),
    (390, 844, 'mobile-portrait'),
    (844, 390, 'mobile-landscape'),
)
DRIFT_MAX = 0.5
OPEN_WATER_MIN = 0.82
FONT_RATIO_MAX = 1.70
SIGHTLINE = (0.22, 0.78, 0.16, 0.82)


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
            const F = window.__fida, g = F && F.game;
            const c = document.getElementById('curtain');
            const playOk = !!(g && g.state === 'play' && g.mode
                && (!args.spot || (g.spotDef && g.spotDef.id === args.spot))
                && (!args.mode || g.modeId === args.mode));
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
            return { ok: !!(playOk && curtainOff && g && !g.warmingCurtain), playOk };
        }""", {'spot': spot, 'mode': mode})
        if last and last.get('ok'):
            return (time.perf_counter() - t0) * 1000.0
        await asyncio.sleep(0.05)
    raise AssertionError(f'did not reach play {spot}/{mode} last={last}')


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
        const omni = document.getElementById('fida-omni-nav-slimshi');
        if (omni) omni.remove();
        F.ui.modalOpen = false;
        F.game.uiBlock = false; F.game.paused = false;
        try { if (window.__fidaPhotoStudio && window.__fidaPhotoStudio.close) window.__fidaPhotoStudio.close(); } catch (e) {}
        try {
            for (const m of ['tai', 'lure', 'sea', 'fly', 'ice', 'raid']) F.profile.tutorial[m] = true;
        } catch (e) {}
        try { F.ui.go(spot, mode); return { ok: true }; }
        catch (e) { return { ok: false, why: String(e && e.stack || e) }; }
    }""", [spot, mode])
    if not info or not info.get('ok'):
        raise AssertionError(f'ui.go({spot},{mode}) failed: {info}')
    await wait_play(page, spot, mode)
    await settle(page, 280)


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
    await settle(page, 220)


async def reset_hud(page):
    await page.evaluate("""() => {
        const F = window.__fida, hp = F && F.ui && F.ui.hudPods;
        document.querySelectorAll('.modal').forEach((el) => el.remove());
        if (F && F.ui) F.ui.modalOpen = false;
        if (F && F.game) { F.game.paused = false; F.game.uiBlock = false; F.game.warmingCurtain = false; F.game.pipOn = true; }
        if (hp) {
          hp.setZen(false);
          F.profile.settings.hudFold = {};
        }
        try { document.activeElement && document.activeElement.blur(); } catch (e) {}
    }""")
    await settle(page, 160)


async def force_live_method(page, mode):
    """Put each method into the live-instrument state the HUD QA needs."""
    await page.evaluate("""(mode) => {
        const F = window.__fida, g = F && F.game, m = g && g.mode;
        if (!g || !m) return { ok: false, why: 'no-mode' };
        g.paused = false; g.uiBlock = false; g.pipOn = true;
        try { g.input.touch = false; } catch (e) {}
        const force = (st) => { try { m.state = st; } catch (e) {} };
        if (mode === 'tai') {
            force('waiting');
        } else if (mode === 'lure') {
            force('retrieve');
        } else if (mode === 'sea') {
            if (m.setRig) { try { m.setRig('jig'); } catch (e) {} }
            force('jig');
            if (m.depthM != null && m.depthM < 4) m.depthM = 18;
        } else if (mode === 'fly') {
            if (m.flyPos && Number.isFinite(m.flyPos.x)) force('drift');
            else force('ready');
        } else if (mode === 'ice') {
            if (m.state === 'drill' || m.state === 'augerOut') force('ready');
            if (!m.flasher) {
                m.flasher = m.flasher || { bottom: 6.2, maxD: 12, jig: 3.4, fish: [{ d: 4.2, near: 0.7, s: 0.6 }], bite: false, mergeLock: false, inZone: true };
            }
            force('jig');
        }
        return { ok: true, state: m.state, mode: g.modeId };
    }""", mode)
    await settle(page, 420)


MEASURE_JS = r"""
(ids) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const skip = (el) => {
    if (!el || !el.isConnected) return true;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    if (parseFloat(cs.opacity || '1') < 0.05) return true;
    if (el.classList.contains('hidden')) return true;
    return false;
  };
  const vis = [];
  for (const id of ids) {
    const el = document.querySelector(id);
    if (skip(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    vis.push({ id, x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
  }
  const overlap = [];
  for (let i = 0; i < vis.length; i++) {
    for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j];
      const ox = Math.min(a.r, b.r) - Math.max(a.x, b.x);
      const oy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
      if (ox > 1.5 && oy > 1.5) overlap.push({ a: a.id, b: b.id, ox: +ox.toFixed(1), oy: +oy.toFixed(1) });
    }
  }
  const sx0 = 0.22 * vw, sx1 = 0.78 * vw, sy0 = 0.16 * vh, sy1 = 0.82 * vh;
  const sightHits = [];
  let sightArea = 0;
  for (const p of vis) {
    const ox = Math.min(p.r, sx1) - Math.max(p.x, sx0);
    const oy = Math.min(p.b, sy1) - Math.max(p.y, sy0);
    if (ox > 0 && oy > 0) {
      const area = ox * oy;
      sightArea += area;
      sightHits.push({ id: p.id, area: +area.toFixed(1), ox: +ox.toFixed(1), oy: +oy.toFixed(1) });
    }
  }
  const sample = 36;
  let covered = 0;
  for (let iy = 0; iy < sample; iy++) {
    for (let ix = 0; ix < sample; ix++) {
      const px = (ix + 0.5) / sample * vw;
      const py = (iy + 0.5) / sample * vh;
      for (const p of vis) {
        if (px >= p.x && px < p.r && py >= p.y && py < p.b) { covered++; break; }
      }
    }
  }
  const hud = document.getElementById('hud');
  const fontSizes = [];
  if (hud) {
    const walk = (el) => {
      if (skip(el) && el !== hud) return;
      for (const child of el.childNodes) {
        if (child.nodeType === 3) {
          const t = (child.textContent || '').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          if (/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF🧭🐾🧰🌾👁📷⚙️▢▣▪▫●○◆◇★☆]+$/u.test(t) && t.length <= 3) continue;
          const cs = getComputedStyle(el);
          const fs = parseFloat(cs.fontSize || '0');
          if (!(fs > 0)) continue;
          fontSizes.push({ fs, t: t.slice(0, 24), tag: el.tagName, id: el.id || '', cls: (el.className || '').toString().slice(0, 40) });
        }
      }
      for (const kid of el.children) walk(kid);
    };
    walk(hud);
  }
  const fsVals = fontSizes.map((x) => x.fs);
  const minFs = fsVals.length ? Math.min(...fsVals) : 0;
  const maxFs = fsVals.length ? Math.max(...fsVals) : 0;
  const fontsSorted = fontSizes.slice().sort((a, b) => a.fs - b.fs);
  return {
    vw, vh,
    pods: vis,
    overlap,
    sightHits,
    sightArea: +sightArea.toFixed(1),
    covered: covered / (sample * sample),
    clear: +(1 - covered / (sample * sample)).toFixed(4),
    minFs, maxFs,
    fontRatio: minFs > 0 ? +(maxFs / minFs).toFixed(3) : 0,
    fonts: fontsSorted.slice(0, 12),
    sonarOn: !!(document.getElementById('sonar') && !document.getElementById('sonar').classList.contains('hidden')),
    flasherOn: !!(document.getElementById('flasher') && !document.getElementById('flasher').classList.contains('hidden')),
    insetOn: !!(document.getElementById('inset') && !document.getElementById('inset').classList.contains('hidden'))
  };
}
"""


async def measure(page):
    return await page.evaluate(MEASURE_JS, list(HUD_PODS))


async def sample_drift(page, n=60):
    return await page.evaluate("""async ({ ids, n }) => {
      const skip = (el) => {
        if (!el || !el.isConnected) return true;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return true;
        if (parseFloat(cs.opacity || '1') < 0.05) return true;
        if (el.classList.contains('hidden')) return true;
        return false;
      };
      const snap = () => {
        const out = {};
        for (const id of ids) {
          const el = document.querySelector(id);
          if (skip(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          out[id] = { x: r.left, y: r.top, w: r.width, h: r.height };
        }
        return out;
      };
      const first = snap();
      let maxD = 0;
      const worst = {};
      for (let i = 0; i < n; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const cur = snap();
        for (const id of Object.keys(first)) {
          if (!cur[id]) continue;
          const dx = Math.abs(cur[id].x - first[id].x);
          const dy = Math.abs(cur[id].y - first[id].y);
          const d = Math.max(dx, dy);
          if (d > maxD) maxD = d;
          if (!worst[id] || d > worst[id]) worst[id] = d;
        }
      }
      return { maxD, worst, first };
    }""", {'ids': list(HUD_PODS), 'n': n})


def fail_overlap(tag, m):
    if m.get('overlap'):
        bits = ', '.join(f"{o['a']}∩{o['b']}" for o in m['overlap'][:6])
        return f'{tag} HUD overlap: {bits}'
    return None


def fail_fonts(tag, m):
    if not m.get('minFs'):
        return None
    if m['minFs'] < 11.5:
        tiny = [x for x in (m.get('fonts') or []) if x.get('fs', 99) < 11.6][:3]
        return f"{tag} HUD micro-text minFs={m['minFs']:.1f}px ({tiny})"
    if m['fontRatio'] > FONT_RATIO_MAX:
        return f"{tag} font ratio {m['fontRatio']} > {FONT_RATIO_MAX} (min={m['minFs']:.1f} max={m['maxFs']:.1f})"
    return None


async def run(url):
    fails = []
    report = {'cases': [], 'fails': []}
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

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

            for mode, spot, shot_name in METHODS:
                for w, h, vtag in VIEWPORTS:
                    tag = f'{mode}/{spot} {vtag} {w}x{h}'
                    await set_viewport(page, w, h)
                    await go_ready(page, spot, mode)
                    await reset_hud(page)
                    await force_live_method(page, mode)
                    m = await measure(page)
                    drift = await sample_drift(page, 60)
                    case = {
                        'tag': tag, 'mode': mode, 'spot': spot, 'vw': m['vw'], 'vh': m['vh'],
                        'clear': m['clear'], 'overlap': m['overlap'], 'sightArea': m['sightArea'],
                        'sightHits': m['sightHits'], 'minFs': m['minFs'], 'maxFs': m['maxFs'],
                        'fontRatio': m['fontRatio'], 'maxDrift': drift['maxD'],
                        'insetOn': m['insetOn'], 'sonarOn': m['sonarOn'], 'flasherOn': m['flasherOn'],
                    }
                    report['cases'].append(case)
                    print(
                        f'  [{tag}] clear={m["clear"]:.1%} drift={drift["maxD"]:.2f}px '
                        f'fonts={m["minFs"]:.1f}-{m["maxFs"]:.1f} r={m["fontRatio"]} '
                        f'sight={m["sightArea"]:.0f} overlap={len(m["overlap"])} '
                        f'inset={int(m["insetOn"])} sonar={int(m["sonarOn"])} flasher={int(m["flasherOn"])}',
                        flush=True,
                    )

                    if drift['maxD'] > DRIFT_MAX:
                        fails.append(f'{tag} maxDriftPx={drift["maxD"]:.2f} > {DRIFT_MAX} worst={drift["worst"]}')

                    landscape = w >= h
                    desktop_or_land = (w >= 900 and h >= 560) or (landscape and w >= 667)
                    if desktop_or_land and m['sightArea'] > 0.5:
                        hits = ', '.join(f"{h0['id']}={h0['area']}" for h0 in m['sightHits'][:6])
                        fails.append(f'{tag} sightline overlap {m["sightArea"]:.1f}px² ({hits})')

                    if w == 1440 and h == 900 and m['clear'] < OPEN_WATER_MIN:
                        fails.append(f'{tag} open-water {m["clear"]:.1%} < {OPEN_WATER_MIN:.0%}')

                    fo = fail_overlap(tag, m)
                    if fo:
                        fails.append(fo)
                    ff = fail_fonts(tag, m)
                    if ff:
                        fails.append(ff)

                    if w == 1440 and h == 900:
                        extra = 18 if mode == 'fly' else 12
                        await page.evaluate("""async (args) => {
                            const F = window.__fida, g = F && F.game;
                            if (g) {
                              g.paused = false;
                              g.uiBlock = false;
                              g.warmingCurtain = false;
                            }
                            const c = document.getElementById('curtain');
                            if (c) {
                              c.classList.remove('on');
                              c.style.display = 'none';
                              c.style.pointerEvents = 'none';
                            }
                            if (args.mode === 'fly' && g) {
                              const skip = document.querySelector('.curtain-skip');
                              if (skip && !skip.disabled) { try { skip.click(); } catch (e) {} }
                              try { g.setTime('morning', 'clear'); g.setHour(10.5); } catch (e) {}
                              g.warmingCurtain = false; g.liveBakeActive = false;
                              const t0 = performance.now();
                              while (performance.now() - t0 < 8000) {
                                const warm = g.warmup && g.warmup.status;
                                if (warm && warm.ready && (performance.now() - t0) >= 2500) break;
                                await new Promise((r) => requestAnimationFrame(r));
                              }
                            }
                            for (let i = 0; i < args.n; i++) await new Promise((r) => requestAnimationFrame(r));
                        }""", {'n': extra, 'mode': mode})
                        dest = SHOT_DIR / shot_name
                        await page.screenshot(path=str(dest), full_page=False)
                        print(f'[SHOT] {dest.name} after {extra} frames', flush=True)

            await set_viewport(page, 390, 844)
            await go_ready(page, 'reservoir', 'tai')
            await reset_hud(page)
            await page.evaluate("""() => {
                const F = window.__fida;
                try { F.game.input.touch = true; } catch (e) {}
            }""")
            await settle(page, 400)
            m = await measure(page)
            tag = 'touch-portrait 390x844'
            fo = fail_overlap(tag, m)
            if fo:
                fails.append(fo)
            report['cases'].append({'tag': tag, 'clear': m['clear'], 'overlap': m['overlap']})
            print(f'  [{tag}] clear={m["clear"]:.1%} overlap={len(m["overlap"])}', flush=True)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    report['fails'] = fails
    report['ok'] = not fails
    (REPORT_DIR / 'five_methods_hud_calm_report_slimshi.json').write_text(
        json.dumps(report, indent=2), encoding='utf-8'
    )
    if fails:
        print(f'\nFAIL {len(fails)}', flush=True)
        for f in fails:
            print(f'  - {f}', flush=True)
        return 1
    print(f'\nPASS cases={len(report["cases"])} fails=0', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8839/')
    args = ap.parse_args()
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    rc = asyncio.run(run(args.url))
    sys.exit(rc)


if __name__ == '__main__':
    main()
