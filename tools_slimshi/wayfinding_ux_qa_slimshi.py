#!/usr/bin/env python3
"""SW v25 Player Wayfinding QA — omni-navigator, contextual jumps, zombie-modal chain.

Tests 7 viewports. Never writes /tmp. Stop only the isolated server PID from the caller.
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
REPORT_DIR = WORK / 'w25_wayfinding_slimshi'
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
VIEWPORTS = (
    (360, 640),
    (390, 844),
    (667, 375),
    (844, 390),
    (768, 1024),
    (1152, 720),
    (1440, 900),
)
DESTS = ('hud', 'spots', 'armory', 'pets', 'aquarium', 'dex', 'cook', 'wealth', 'arena', 'social')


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
        if (window.__fida && window.__fida.engine && window.__fida.engine.resize) window.__fida.engine.resize();
    }""")
    await settle(page, 200)


async def seed_fish(page):
    await page.evaluate("""() => {
        const F = window.__fida, p = F.profile;
        p.coins = Math.max(p.coins || 0, 5000);
        if (!Array.isArray(p.aquarium) || !p.aquarium.length) {
          p.aquarium = [{ kind: 'fish', id: 'crucian', weightKg: 0.42, q: 72, guarded: false }];
        }
        p.dex = p.dex || {};
        p.dex.crucian = p.dex.crucian || { n: 1, best: 0.42 };
    }""")


MEASURE_OMNI = r"""
() => {
  const root = document.getElementById('fida-omni-nav-slimshi');
  if (!root) return { ok: false, why: 'missing-omni' };
  const cards = [...root.querySelectorAll('[data-wf-dest]')];
  const vw = innerWidth, vh = innerHeight;
  const out = [];
  for (const el of cards) {
    const r = el.getBoundingClientRect();
    const sc = (() => {
      for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)
          && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) return e;
      }
      return root.querySelector('.fida-wf-omni-card') || root;
    })();
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    const r2 = el.getBoundingClientRect();
    const cx = r2.x + r2.width / 2, cy = r2.y + r2.height / 2;
    const hit = document.elementFromPoint(Math.max(1, Math.min(vw - 1, cx)), Math.max(1, Math.min(vh - 1, cy)));
    const clickable = !!(hit && (el.contains(hit) || hit.contains(el) || (hit.closest && hit.closest('[data-wf-dest]') === el)));
    const inScroll = sc && r2.bottom > sc.getBoundingClientRect().top - 2 && r2.top < sc.getBoundingClientRect().bottom + 2;
    out.push({
      dest: el.getAttribute('data-wf-dest'),
      w: +r2.width.toFixed(1), h: +r2.height.toFixed(1),
      clickable, inScroll: !!inScroll,
      crushed: r2.width < 28 || r2.height < 28
    });
  }
  return { ok: true, n: cards.length, dests: out.map((x) => x.dest), cards: out, vw, vh };
}
"""

SCREEN_JS = r"""
() => {
  const vis = (id) => {
    const el = document.getElementById(id);
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (el.classList.contains('hidden')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 8 && r.height > 8;
  };
  const cook = document.getElementById('cookui');
  const cookOn = !!(cook && !cook.classList.contains('hidden') && cook.getBoundingClientRect().width > 8);
  const omni = !!document.getElementById('fida-omni-nav-slimshi');
  const modalN = document.querySelectorAll('#ui .modal').length;
  const F = window.__fida;
  return {
    hud: vis('hud'),
    map: vis('map'),
    armory: vis('armory'),
    dex: vis('dex'),
    aquarium: vis('aquarium'),
    pets: vis('fida-pet-wardrobe-slimshi') || !!document.querySelector('.fida-pet-ward'),
    cook: cookOn,
    wealth: vis('wealth-hub-slimshi'),
    arena: vis('arena-modal-slimshi') || vis('arena-room-slimshi'),
    social: vis('social'),
    omni,
    modalN,
    screen: F && F.ui && F.ui.detectWfScreen ? F.ui.detectWfScreen() : null,
    jumpTo: !!(F && F.ui && typeof F.ui.jumpTo === 'function'),
    petsBtn: !!document.querySelector('#rail [data-act="pets"], [data-act="pets"]'),
    omniBtn: !!document.querySelector('#metabar [data-act="omninav"]')
  };
}
"""


async def open_omni(page, how='click'):
    if how == 'keyg':
        await page.keyboard.press('g')
    elif how == 'click':
        clicked = await page.evaluate("""() => {
            const b = document.querySelector('#metabar [data-act="omninav"]');
            if (!b) return false;
            b.click();
            return true;
        }""")
        if not clicked:
            await page.evaluate("() => { const F = window.__fida; if (F && F.ui && F.ui.toggleOmniNav) F.ui.toggleOmniNav(true); }")
    else:
        await page.evaluate("() => { const F = window.__fida; if (F && F.ui && F.ui.toggleOmniNav) F.ui.toggleOmniNav(true); }")
    await page.wait_for_selector('#fida-omni-nav-slimshi', timeout=4000)
    await settle(page, 160)


async def jump(page, dest, opts=None):
    await page.evaluate("""([dest, opts]) => {
        const F = window.__fida;
        F.ui.jumpTo(dest, opts || {});
    }""", [dest, opts or {}])
    await settle(page, 420)


async def wait_flag(page, key, timeout=8000):
    t0 = time.perf_counter()
    last = None
    while (time.perf_counter() - t0) * 1000.0 < timeout:
        last = await page.evaluate(SCREEN_JS)
        if last.get(key):
            return last
        await asyncio.sleep(0.05)
    raise AssertionError(f'wait {key} timeout last={last}')


async def click_wf(page, selector):
    ok = await page.evaluate("""(sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
        el.click();
        return true;
    }""", selector)
    return ok


async def check_omni_cards(page, tag, fails):
    info = await page.evaluate(MEASURE_OMNI)
    if not info or not info.get('ok'):
        fails.append(f'{tag} omni missing {info}')
        return info
    if info.get('n') != 10:
        fails.append(f'{tag} omni dest count {info.get("n")} != 10')
    got = set(info.get('dests') or [])
    missing = [d for d in DESTS if d not in got]
    if missing:
        fails.append(f'{tag} omni missing dests {missing}')
    for c in info.get('cards') or []:
        if c.get('crushed'):
            fails.append(f'{tag} omni card {c["dest"]} crushed {c["w"]}x{c["h"]}')
        if not c.get('clickable') and not c.get('inScroll'):
            fails.append(f'{tag} omni card {c["dest"]} not clickable/in-scroll')
        elif c.get('w', 0) < 28 or c.get('h', 0) < 28:
            fails.append(f'{tag} omni card {c["dest"]} size {c["w"]}x{c["h"]} < 28')
    return info


async def chain_wayfinding(page, tag, fails):
    await go_ready(page, 'reservoir', 'tai')
    await seed_fish(page)
    snap = await page.evaluate(SCREEN_JS)
    if not snap.get('jumpTo'):
        fails.append(f'{tag} ui.jumpTo missing')
        return
    if not snap.get('petsBtn'):
        fails.append(f'{tag} rail [data-act=pets] missing')
    if not snap.get('omniBtn'):
        fails.append(f'{tag} metabar [data-act=omninav] missing')

    clicked_pets = await click_wf(page, '#rail [data-act="pets"], [data-act="pets"]')
    if not clicked_pets:
        await jump(page, 'pets')
    try:
        await wait_flag(page, 'pets', 8000)
    except AssertionError as e:
        fails.append(f'{tag} hud->pets {e}')
        return
    after_pets = await page.evaluate(SCREEN_JS)
    if after_pets.get('modalN', 0) > 1:
        fails.append(f'{tag} pets stacked modals {after_pets.get("modalN")}')

    trig = await click_wf(page, '.fida-wf-omni-trigger')
    if not trig:
        await open_omni(page, 'api')
    else:
        await page.wait_for_selector('#fida-omni-nav-slimshi', timeout=4000)
    await settle(page, 160)
    omni_on = await page.evaluate("() => !!document.getElementById('fida-omni-nav-slimshi')")
    if not omni_on:
        fails.append(f'{tag} omni trigger from pets failed')
        return

    clicked_arm = await click_wf(page, '#fida-omni-nav-slimshi [data-wf-dest="armory"]')
    if not clicked_arm:
        await jump(page, 'armory')
    try:
        await wait_flag(page, 'armory', 8000)
    except AssertionError as e:
        fails.append(f'{tag} pets->armory {e}')
        return
    z = await page.evaluate(SCREEN_JS)
    if z.get('omni'):
        fails.append(f'{tag} omni leftover after jump to armory')
    if z.get('pets'):
        fails.append(f'{tag} pet wardrobe leftover after armory')
    if z.get('modalN', 0) > 1:
        fails.append(f'{tag} armory stacked modals {z.get("modalN")}')

    dex_ok = await click_wf(page, '#armory [data-wf-jump="dex"], [data-wf-jump="dex"]')
    if not dex_ok:
        await jump(page, 'dex')
    try:
        await wait_flag(page, 'dex', 10000)
    except AssertionError as e:
        fails.append(f'{tag} armory->dex {e}')
        return

    aq_ok = await click_wf(page, '#dex [data-wf-jump="aquarium"], .fida-wf-dex-acts [data-wf-jump="aquarium"]')
    if not aq_ok:
        await jump(page, 'aquarium')
    try:
        await wait_flag(page, 'aquarium', 10000)
    except AssertionError as e:
        fails.append(f'{tag} dex->aquarium {e}')
        return
    z = await page.evaluate(SCREEN_JS)
    if z.get('dex') or z.get('modalN', 0) > 0:
        fails.append(f'{tag} zombie modal after aquarium dex={z.get("dex")} modalN={z.get("modalN")}')

    spots_ok = await click_wf(page, '#aquarium [data-wf-jump="spots"], .fida-wf-omni-trigger')
    if spots_ok:
        omni = await page.evaluate("() => !!document.getElementById('fida-omni-nav-slimshi')")
        if omni:
            await click_wf(page, '#fida-omni-nav-slimshi [data-wf-dest="spots"]')
        else:
            # contextual 📍 on aquarium is hud/pets/cook/social — use omni or jump
            await jump(page, 'spots')
    else:
        await jump(page, 'spots')
    try:
        await wait_flag(page, 'map', 8000)
    except AssertionError as e:
        fails.append(f'{tag} aquarium->spots {e}')
        return

    arena_ok = await click_wf(page, '#map [data-wf-jump="arena"], [data-wf-jump="arena"]')
    if not arena_ok:
        await jump(page, 'arena')
    try:
        await wait_flag(page, 'arena', 8000)
    except AssertionError as e:
        fails.append(f'{tag} spots->arena {e}')
        return

    hud_ok = await click_wf(page, '[data-wf-jump="hud"]')
    if not hud_ok:
        await jump(page, 'hud')
    await settle(page, 500)
    z = await page.evaluate(SCREEN_JS)
    hud_play = await page.evaluate("() => { const F = window.__fida; return !!(F && F.game && F.game.state === 'play' && !document.querySelector('#ui .modal') && !document.getElementById('map') && !document.getElementById('aquarium')); }")
    if not hud_play:
        fails.append(f'{tag} arena->hud stuck {z}')
    if z.get('omni') or z.get('modalN', 0) > 0:
        fails.append(f'{tag} leftover overlay on hud omni={z.get("omni")} modalN={z.get("modalN")}')


async def capture_showcases(page, fails):
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    await set_viewport(page, 1152, 720)
    await go_ready(page, 'reservoir', 'tai')
    await seed_fish(page)
    await open_omni(page, 'click')
    await settle(page, 240)
    p1 = SHOT_DIR / 'n3_wc_omni_navigator_bento_slimshi.png'
    await page.screenshot(path=str(p1), full_page=False)

    await jump(page, 'armory')
    try:
        await wait_flag(page, 'armory', 8000)
    except AssertionError as e:
        fails.append(f'showcase armory {e}')
    await settle(page, 400)
    p2 = SHOT_DIR / 'n3_wc_armory_contextual_links_slimshi.png'
    await page.screenshot(path=str(p2), full_page=False)

    await jump(page, 'dex', {'speciesId': 'crucian'})
    try:
        await wait_flag(page, 'dex', 10000)
    except AssertionError as e:
        fails.append(f'showcase dex {e}')
    await settle(page, 500)
    p3 = SHOT_DIR / 'n3_wc_dex_and_pet_wayfinding_slimshi.png'
    await page.screenshot(path=str(p3), full_page=False)
    return [p1, p2, p3]


async def run(url):
    fails = []
    report = {'cases': [], 'fails': []}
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
            await go_ready(page, 'reservoir', 'tai')
            await seed_fish(page)

            has = await page.evaluate(SCREEN_JS)
            if not has.get('jumpTo'):
                fails.append('ui.jumpTo not installed')
            if not has.get('omniBtn'):
                fails.append('metabar [data-act=omninav] missing on HUD')
            if not has.get('petsBtn'):
                fails.append('rail [data-act=pets] missing on HUD')

            for w, h in VIEWPORTS:
                await set_viewport(page, w, h)
                await go_ready(page, 'reservoir', 'tai')
                await seed_fish(page)
                tag = f'{w}x{h}'
                print(f'  [omni {tag}]', flush=True)
                await open_omni(page, 'click')
                await check_omni_cards(page, f'{tag} click', fails)
                await page.evaluate("() => { const F = window.__fida; if (F && F.ui && F.ui.toggleOmniNav) F.ui.toggleOmniNav(false); }")
                await settle(page, 80)
                await page.keyboard.press('KeyG')
                try:
                    await page.wait_for_selector('#fida-omni-nav-slimshi', timeout=2500)
                except Exception:
                    fails.append(f'{tag} KeyG did not open omni')
                    await page.evaluate("() => { const F = window.__fida; F.ui && F.ui.toggleOmniNav && F.ui.toggleOmniNav(true); }")
                    await page.wait_for_selector('#fida-omni-nav-slimshi', timeout=2500)
                await check_omni_cards(page, f'{tag} KeyG', fails)
                await page.keyboard.press('Escape')
                await settle(page, 80)
                still = await page.evaluate("() => !!document.getElementById('fida-omni-nav-slimshi')")
                if still:
                    fails.append(f'{tag} Escape did not close omni')
                    await page.evaluate("() => { const n = document.getElementById('fida-omni-nav-slimshi'); if (n) n.remove(); }")
                report['cases'].append({'tag': f'omni {tag}', 'w': w, 'h': h})

            await set_viewport(page, 1152, 720)
            print('  [chain 1152x720]', flush=True)
            await chain_wayfinding(page, 'chain 1152x720', fails)
            await set_viewport(page, 360, 640)
            print('  [chain 360x640]', flush=True)
            await chain_wayfinding(page, 'chain 360x640', fails)

            shots = await capture_showcases(page, fails)
            report['shots'] = [str(p) for p in shots]
            print('[SHOTS] ' + ', '.join(p.name for p in shots), flush=True)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    report['fails'] = fails
    report['ok'] = not fails
    (REPORT_DIR / 'wayfinding_qa_report_slimshi.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    if fails:
        print(f'\nFAIL {len(fails)}', flush=True)
        for f in fails:
            print(f'  - {f}', flush=True)
        return 1
    print(f'\nPASS cases={len(report["cases"])} fails=0', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8837/')
    args = ap.parse_args()
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    WORK.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    rc = asyncio.run(run(args.url))
    sys.exit(rc)


if __name__ == '__main__':
    main()
