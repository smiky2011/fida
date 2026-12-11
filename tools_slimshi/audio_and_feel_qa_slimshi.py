#!/usr/bin/env python3
"""SW v29 procedural spatial acoustics + cast-aim sweet-spot + tactile feel QA.

Boots Chrome on the isolated server, clicks to unlock AudioContext, and verifies
mass-scaled water-entry pitch/pan, fight-tension singing + mute/leak cleanup,
and emerald chum/structure sweet-spot lock. Captures
n3_wf_castaim_sweetspot_and_feel_slimshi.png.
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
REPORT_DIR = WORK / 'w29_audio_feel_slimshi'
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
SHOT_NAME = 'n3_wf_castaim_sweetspot_and_feel_slimshi.png'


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


async def wait_play(page, spot='reservoir', mode='lure', max_ms=CURTAIN_MS):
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


async def go_ready(page, spot='reservoir', mode='lure'):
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


UNLOCK_JS = """() => {
  window.__FIDA_FAST_TEST__ = true;
  document.documentElement.classList.add('fida-fast-test-slimshi');
  const F = window.__fida;
  if (F && F.game && typeof F.game.firstInteraction === 'function') F.game.firstInteraction();
  const c = document.querySelector('canvas');
  if (c) {
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 300 }));
    c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 300 }));
  }
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 400, clientY: 300 }));
  return !!(F && F.sfx);
}"""

WATER_JS = """(args) => {
  const F = window.__fida;
  const sfx = F && F.sfx;
  if (!sfx || typeof sfx.waterEntry !== 'function') return { ok: false, why: 'no-waterEntry' };
  sfx.waterEntry({ weightG: args.weightG, pan: args.pan, kind: args.kind });
  const d = sfx._diagSlimshi || {};
  return { ok: true, hz: d.lastSplashHz, pan: d.lastSplashPan, live: d.liveLoopNodes };
}"""

FIGHT_JS = """(args) => {
  const F = window.__fida;
  const sfx = F && F.sfx;
  if (!sfx || typeof sfx.setFightTension !== 'function') return { ok: false, why: 'no-setFightTension' };
  if (args.op === 'set') sfx.setFightTension(args.t);
  if (args.op === 'end') sfx.setFightTension(0);
  if (args.op === 'mute') sfx.setAdMuted(true);
  if (args.op === 'unmute') sfx.setAdMuted(false);
  const d = sfx._diagSlimshi || {};
  return { ok: true, gain: d.activeFightGain, live: d.liveLoopNodes, ticks: d.navTicks };
}"""

SWEET_JS = """(args) => {
  const F = window.__fida, g = F && F.game;
  if (!g) return { ok: false, why: 'no-game' };
  g.paused = false; g.uiBlock = false; g.warmingCurtain = false; g.state = 'play';
  const AIM = g.castAim || (g.mode && g.mode.castAim);
  if (!AIM || typeof AIM.show !== 'function') return { ok: false, why: 'no-castAim' };
  const cam = g.camera && g.camera.position;
  const yaw = g.camYaw || 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = Math.cos(yaw), rz = Math.sin(yaw);
  const mk = (d, side) => ({
    x: cam.x + fx * d + rx * side,
    y: 0,
    z: cam.z + fz * d + rz * side
  });
  const chumAt = mk(7.2, 0);
  if (!g.chum) g.chum = { balls: [], until: 0, strength: 1, at: chumAt };
  g.chum.balls = [{ at: chumAt, t: (g.time || 1) - 20 }];
  if (g.chum.at && g.chum.at.copy) g.chum.at.copy(chumAt);
  else g.chum.at = chumAt;
  g.chum.until = (g.time || 1) + 200;
  g.chum.strength = 1;
  AIM.show(chumAt, 1.85, 'ok');
  const sweet = AIM.lastState || {};
  const chumVal = typeof g.chumAt === 'function' ? g.chumAt(chumAt) : 0;

  g.chum.balls = [];
  let openPt = mk(11.5, 4.2);
  let openNs = 99;
  for (let d = 5; d <= 16; d += 1.4) {
    for (let s = -5; s <= 5; s += 1.4) {
      const p = mk(d, s);
      const ns = g.mode && g.mode.structures && g.mode.structures.near ? g.mode.structures.near(p) : null;
      const edge = ns && Number.isFinite(ns.edge) ? ns.edge : 99;
      if (edge > 2.4) { openPt = p; openNs = edge; break; }
    }
  }
  AIM.show(openPt, 1.4, 'ok');
  const open = AIM.lastState || {};

  g.chum.balls = [{ at: chumAt, t: (g.time || 1) - 20 }];
  AIM.show(chumAt, 1.85, 'ok');
  return {
    ok: true,
    chumVal,
    sweet: !!sweet.sweetSpot,
    sweetVisible: !!sweet.visible,
    open: !!open.sweetSpot,
    openEdge: openNs,
    last: AIM.lastState,
    inSweet: !!AIM.inSweetSpot
  };
}"""

NAV_JS = """() => {
  const F = window.__fida;
  const sfx = F && F.sfx;
  if (!sfx || typeof sfx.navTick !== 'function') return { ok: false };
  const before = (sfx._diagSlimshi && sfx._diagSlimshi.navTicks) || 0;
  sfx.navTick();
  const after = (sfx._diagSlimshi && sfx._diagSlimshi.navTicks) || 0;
  return { ok: after > before, before, after };
}"""

AD_JS = """async () => {
  const F = window.__fida;
  const sfx = F && F.sfx;
  const portal = F && F.portal;
  if (!sfx) return { ok: false, why: 'no-sfx' };
  sfx.setFightTension(0.82);
  const midBefore = (sfx._diagSlimshi && sfx._diagSlimshi.activeFightGain) || 0;
  if (!portal || typeof portal.requestRewardedAd !== 'function') {
    sfx.setAdMuted(true);
    const g = (sfx._diagSlimshi && sfx._diagSlimshi.activeFightGain) || 0;
    return { ok: true, via: 'setAdMuted', gain: g, midBefore };
  }
  const pending = portal.requestRewardedAd({ reason: 'qa-feel' });
  await new Promise((r) => setTimeout(r, 60));
  const g = (sfx._diagSlimshi && sfx._diagSlimshi.activeFightGain) || 0;
  const muted = !!portal.adMuted;
  pending.then(() => {}).catch(() => {});
  const overlay = document.getElementById('fida-sponsor-ad-slimshi');
  if (overlay) overlay.remove();
  sfx.setAdMuted(false);
  if (portal) portal.adMuted = false;
  return { ok: true, via: 'portal', gain: g, muted, midBefore };
}"""

LEAK_JS = """async () => {
  const F = window.__fida;
  const sfx = F && F.sfx;
  if (!sfx) return { ok: false };
  for (let i = 0; i < 25; i++) {
    sfx.waterEntry({ weightG: i % 2 ? 10 : 48, pan: i % 2 ? 0.4 : -0.4, kind: i % 2 ? 'lure' : 'jig' });
    sfx.setFightTension(0.82);
    sfx.setFightTension(0);
  }
  await new Promise((r) => setTimeout(r, 1100));
  const d = sfx._diagSlimshi || {};
  return { ok: true, live: d.liveLoopNodes, gain: d.activeFightGain };
}"""

AIM_POINT_JS = """() => {
  const F = window.__fida, g = F && F.game;
  if (!g) return { ok: false };
  g.paused = false; g.uiBlock = false; g.state = 'play';
  const AIM = g.castAim || (g.mode && g.mode.castAim);
  if (!AIM) return { ok: false };
  const cam = g.camera.position;
  const yaw = g.camYaw || 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const at = { x: cam.x + fx * 7.2, y: 0, z: cam.z + fz * 7.2 };
  if (!g.chum) g.chum = { balls: [], until: 0, strength: 1, at };
  g.chum.balls = [{ at, t: (g.time || 1) - 22 }];
  g.chum.at = at;
  g.chum.until = (g.time || 1) + 240;
  g.chum.strength = 1;
  AIM.holdVisible = true;
  const origShow = AIM.show.bind(AIM);
  AIM.show = (_to, spreadR, _kind, from, arcH) => origShow(at, spreadR > 1 ? spreadR : 2.05, 'ok', from, arcH);
  if (g.mode && g.mode.aim && g.mode.aim.set) g.mode.aim.set(at.x, 0, at.z);
  origShow(at, 2.05, 'ok');
  return { ok: true, last: AIM.lastState, inSweet: !!AIM.inSweetSpot };
}"""


async def run(url):
    fails = []
    report = {'cases': [], 'fails': []}
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    SHOT_DIR.mkdir(parents=True, exist_ok=True)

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
            await page.evaluate("""() => {
                window.__FIDA_FAST_TEST__ = true;
                document.documentElement.classList.add('fida-fast-test-slimshi');
            }""")
            await go_ready(page, 'reservoir', 'lure')

            title = page.locator('#title, canvas, #hud').first
            try:
                await title.click(position={'x': 40, 'y': 40}, timeout=1500)
            except Exception:
                await page.mouse.click(420, 320)
            unlocked = await page.evaluate(UNLOCK_JS)
            if not unlocked:
                fails.append('sfx not exported on window.__fida')
            await asyncio.sleep(0.12)

            fly = await page.evaluate(WATER_JS, {'weightG': 0.4, 'pan': -0.55, 'kind': 'fly'})
            lure = await page.evaluate(WATER_JS, {'weightG': 10, 'pan': 0.0, 'kind': 'lure'})
            jig = await page.evaluate(WATER_JS, {'weightG': 48, 'pan': 0.55, 'kind': 'jig'})
            print(f'  [splash] fly={fly} lure={lure} jig={jig}', flush=True)
            report['cases'].append({'tag': 'splash', 'fly': fly, 'lure': lure, 'jig': jig})
            if not (fly.get('ok') and lure.get('ok') and jig.get('ok')):
                fails.append(f'waterEntry missing {fly} {lure} {jig}')
            else:
                if not (fly['hz'] > lure['hz'] > jig['hz']):
                    fails.append(f'lastSplashHz not monotonic fly={fly["hz"]} lure={lure["hz"]} jig={jig["hz"]}')
                if not (850 <= fly['hz'] <= 1150):
                    fails.append(f'fly Hz {fly["hz"]} outside 850-1150')
                if not (360 <= lure['hz'] <= 520):
                    fails.append(f'lure Hz {lure["hz"]} outside 360-520')
                if not (165 <= jig['hz'] <= 250):
                    fails.append(f'jig Hz {jig["hz"]} outside 165-250')
                if not (fly['pan'] < -0.15):
                    fails.append(f'fly pan {fly["pan"]} not < -0.15')
                if not (jig['pan'] > 0.15):
                    fails.append(f'jig pan {jig["pan"]} not > +0.15')

            ramp = await page.evaluate(FIGHT_JS, {'op': 'set', 't': 0.82})
            print(f'  [fight ramp] {ramp}', flush=True)
            if not ramp.get('ok') or not (ramp.get('gain') or 0) > 0:
                fails.append(f'fight tension 0.82 did not ramp gain: {ramp}')
            end = await page.evaluate(FIGHT_JS, {'op': 'end'})
            await asyncio.sleep(0.09)
            end2 = await page.evaluate(FIGHT_JS, {'op': 'end'})
            print(f'  [fight end] {end2}', flush=True)
            if (end2.get('gain') or 0) != 0:
                fails.append(f'activeFightGain after fight end is {end2.get("gain")}, want 0')

            await page.evaluate(FIGHT_JS, {'op': 'set', 't': 0.82})
            ad = await page.evaluate(AD_JS)
            print(f'  [ad mute] {ad}', flush=True)
            report['cases'].append({'tag': 'ad-mute', **(ad or {})})
            if not ad.get('ok') or (ad.get('gain') or 0) != 0:
                fails.append(f'requestRewardedAd/setAdMuted did not drop fight gain to 0: {ad}')
            await page.evaluate(FIGHT_JS, {'op': 'unmute'})
            await page.evaluate(FIGHT_JS, {'op': 'end'})
            await asyncio.sleep(0.12)

            leak = await page.evaluate(LEAK_JS)
            print(f'  [leak 25 cycles] {leak}', flush=True)
            report['cases'].append({'tag': 'leak', **(leak or {})})
            if (leak.get('live') or 0) != 0:
                fails.append(f'liveLoopNodes after 25 cycles is {leak.get("live")}, want 0')
            if (leak.get('gain') or 0) != 0:
                fails.append(f'activeFightGain after 25 cycles is {leak.get("gain")}, want 0')

            nav = await page.evaluate(NAV_JS)
            print(f'  [navTick] {nav}', flush=True)
            if not nav.get('ok'):
                fails.append(f'navTick did not increment: {nav}')

            sweet = await page.evaluate(SWEET_JS)
            print(f'  [sweet-spot] {sweet}', flush=True)
            report['cases'].append({'tag': 'sweet', **(sweet or {})})
            if not sweet.get('ok'):
                fails.append(f'cast-aim missing: {sweet}')
            else:
                if not sweet.get('sweet'):
                    fails.append(f'chummed baited zone did not lock sweet-spot: {sweet}')
                if sweet.get('open'):
                    fails.append(f'open water reported sweet-spot true: {sweet}')

            await page.evaluate(AIM_POINT_JS)
            await settle(page, 220)
            shot = SHOT_DIR / SHOT_NAME
            await page.screenshot(path=str(shot), full_page=False)
            print(f'[SHOT] {shot}', flush=True)
            report['shot'] = str(shot)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    report['fails'] = fails
    report['ok'] = not fails
    (REPORT_DIR / 'audio_and_feel_report_slimshi.json').write_text(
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
    ap.add_argument('--url', default='http://127.0.0.1:8841/')
    args = ap.parse_args()
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    WORK.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    rc = asyncio.run(run(args.url))
    sys.exit(rc)


if __name__ == '__main__':
    main()
