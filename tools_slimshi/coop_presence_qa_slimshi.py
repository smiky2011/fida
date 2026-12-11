#!/usr/bin/env python3
"""SW v30 co-angler presence + trophy broadcast QA against an isolated social server.

Registers two real anglers (AnglerA / AnglerB), pulses both into reservoir, checks
#map spot badges show 2 (and 0 fake bots), lands a real trophy as AnglerB, and
asserts AnglerA's client receives a deduped toast with is_dev isolation.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import urllib.error
import urllib.request
from http.cookies import SimpleCookie
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / 'tmp_work_slimshi' / 'w30_presence_slimshi'
SHOT_DIR = ROOT / 'tmp_work_slimshi'
REPORT_DIR = WORK
sys.path.insert(0, str(ROOT / 'server_slimshi'))
import rules_slimshi as R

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
PIN = 'trout42x'


def with_query(url, **kv):
    base = url.strip()
    if not base.endswith('/') and '?' not in base:
        base += '/'
    joiner = '&' if '?' in base else '?'
    return base + joiner + '&'.join(f'{k}={v}' for k, v in kv.items())


class ApiClient:
    def __init__(self, url, dev=False):
        self.url = url.rstrip('/')
        self.token = None
        self.user_id = None
        self.name = None
        self.dev = dev

    def post(self, name, body=None):
        data = json.dumps(body or {}).encode()
        req = urllib.request.Request(self.url + '/api/' + name, data=data, method='POST')
        req.add_header('Content-Type', 'application/json')
        if self.token:
            req.add_header('Authorization', 'Bearer ' + self.token)
        if self.dev:
            req.add_header('X-Fida-Dev', '1')
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                out = json.loads(r.read() or b'{}')
                sc = r.headers.get('Set-Cookie')
                if sc:
                    c = SimpleCookie()
                    c.load(sc)
                    if 'fida_sid_slimshi' in c:
                        self.token = c['fida_sid_slimshi'].value
                return r.status, out
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b'{}')


def catch_valid(species='grasscarp', spot='reservoir', mode='tai'):
    sp = R.CONTENT.species[species]
    lo, hi = sp['len']
    q = int(round(100 * (0.45 ** (1 / 0.9))))
    cm = max(lo, min(hi, lo + (hi - lo) * (q / 100) ** 0.9))
    kg = round(R.weight_kg(sp, cm), 2)
    return {'species': species, 'cm': round(cm, 1), 'kg': kg, 'q': q, 'spot': spot, 'mode': mode}


def register(url, account, dev=False):
    c = ApiClient(url, dev=dev)
    payload = {'account': account, 'name': account, 'password': PIN, 'pin': PIN, 'devMode': bool(dev)}
    st, out = c.post('register', payload)
    if st == 409:
        st, out = c.post('login', payload)
    if st != 200:
        raise RuntimeError(f'register {account} failed {st} {out}')
    c.user_id = out.get('user', {}).get('id')
    c.name = out.get('user', {}).get('name')
    c.token = out.get('token') or c.token
    return c


def land_trophy(cl, species='grasscarp', spot='reservoir', mode='tai'):
    f = catch_valid(species, spot, mode)
    st, out = cl.post('hook', f)
    if st != 200:
        return st, out
    tk = out['ticket']
    time.sleep(2.2)
    return cl.post('land', {**f, 'ticket': tk})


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


async def wait_coop(page, max_ms=8000):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        ok = await page.evaluate("() => !!(window.__fida && window.__fida.coopPresence && window.__fida.coopPresence.pulse)")
        if ok:
            return True
        await asyncio.sleep(0.05)
    raise AssertionError('coopPresence module did not attach')


async def run(url):
    fails = []
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    SHOT_DIR.mkdir(parents=True, exist_ok=True)

    a = register(url, 'AnglerA')
    b = register(url, 'AnglerB')
    d = register(url, 'AnglerDev', dev=True)
    st, out = a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': False})
    if st != 200 or not out.get('ok'):
        fails.append(f'AnglerA pulse failed {st} {out}')
    st, out = b.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': False})
    if st != 200 or not out.get('ok'):
        fails.append(f'AnglerB pulse failed {st} {out}')
    st, out = a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': False})
    spots = (out or {}).get('spots') or {}
    if spots.get('reservoir') != 2:
        fails.append(f'API reservoir count expected 2 got {spots}')
    if any(k not in ('reservoir',) for k in spots):
        fails.append(f'API leaked extra spots (possible bots) {spots}')
    st, out = d.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': True})
    if (out or {}).get('spots', {}).get('reservoir') != 1:
        fails.append(f'dev sandbox reservoir should be 1 got {out}')
    st, out = a.post('presence_pulse', {'spot': 'reservoir', 'mode': 'tai', 'devMode': False})
    if (out or {}).get('spots', {}).get('reservoir') != 2:
        fails.append(f'normal pulse counted a dev angler {out}')

    page_errs = []
    async with async_playwright() as p:
        browser = await launch_browser(p)
        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        await ctx.add_cookies([{
            'name': 'fida_sid_slimshi',
            'value': a.token,
            'url': url if url.endswith('/') else url + '/',
        }])
        await ctx.add_init_script("window.__FIDA_FAST_TEST__ = true;")
        page = await ctx.new_page()
        page.set_default_timeout(30000)
        page.on('pageerror', lambda e: page_errs.append(str(e)[:240]))
        page.on('console', lambda m: page_errs.append(m.text[:240]) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        try:
            boot_url = with_query(url, **{'probe': '1', 'q': 'medium'})
            await page.goto(boot_url, wait_until='commit')
            boot_ms = await wait_title_ready(page)
            print(f'[BOOT] title ready in {boot_ms:.0f}ms', flush=True)
            await page.evaluate("() => { window.__FIDA_FAST_TEST__ = true; }")
            await wait_coop(page)
            await page.evaluate("""() => {
                const F = window.__fida;
                try { F.profile.lastSpot = 'reservoir'; F.profile.lastMode = 'tai'; } catch (e) {}
                try { F.ui.map(); } catch (e) {}
            }""")
            await asyncio.sleep(0.35)
            await page.evaluate("() => window.__fida.coopPresence.pulse({force:true})")
            await asyncio.sleep(0.25)
            snap = await page.evaluate("""() => {
                const F = window.__fida;
                const st = F.coopPresence.getState();
                const map = document.getElementById('map');
                const rows = [...document.querySelectorAll('[data-coop-spot]')].map((el) => ({
                    id: el.getAttribute('data-coop-spot'),
                    text: (el.textContent || '').trim()
                }));
                const bots = [...document.querySelectorAll('#map, #coop-omni-presence-slimshi')].map((n) => n && n.textContent || '').join(' ');
                return {
                    spots: st.spots,
                    peers: st.sameSpotPeers,
                    mapOn: !!map,
                    rows,
                    bots: /bot|npc|dummy|fake|robot|机器人/i.test(bots),
                    reservoirText: (document.querySelector('[data-coop-spot="reservoir"]') || {}).textContent || ''
                };
            }""")
            if not snap.get('mapOn'):
                fails.append('#map did not open for spot presence badges')
            if (snap.get('spots') or {}).get('reservoir') != 2:
                fails.append(f'client spots.reservoir expected 2 got {snap.get("spots")}')
            extra = [k for k in (snap.get('spots') or {}) if k != 'reservoir']
            if extra:
                fails.append(f'client extra spots (bots?) {extra}')
            if '2' not in str(snap.get('reservoirText') or ''):
                fails.append(f'reservoir badge missing 2: {snap.get("rows")}')
            if snap.get('bots'):
                fails.append('bot-like copy found in presence UI')
            peer_names = [p.get('name') for p in (snap.get('peers') or [])]
            if 'AnglerB' not in peer_names:
                fails.append(f'sameSpotPeers missing AnglerB: {peer_names}')

            await page.evaluate("() => window.__fida.coopPresence.pulse({force:true})")
            await asyncio.sleep(0.15)
            st, land = land_trophy(b)
            if st != 200 or not (land or {}).get('catch'):
                fails.append(f'AnglerB trophy land failed {st} {land}')
            catch_id = (land or {}).get('catch')
            st, land_dev = land_trophy(d)
            if st != 200:
                fails.append(f'dev trophy land failed {st} {land_dev}')
            await page.evaluate("() => window.__fida.coopPresence.pulse({force:true})")
            await asyncio.sleep(0.35)
            toast = await page.evaluate("""(catchId) => {
                const F = window.__fida;
                const st = F.coopPresence.getState();
                const ids = (st.recentTrophies || []).map((t) => t.catchId);
                const card = document.querySelector(`[data-coop-catch="${catchId}"]`);
                const txt = card ? (card.textContent || '') : '';
                return {
                    ids,
                    toast: !!(card && (txt.includes('AnglerB') || txt.includes('钓友'))),
                    toastText: txt.trim(),
                    trophies: st.recentTrophies
                };
            }""", catch_id)
            ids = toast.get('ids') or []
            if catch_id not in ids:
                fails.append(f'AnglerA did not receive trophy catchId {catch_id} ids={ids} trophies={toast.get("trophies")}')
            if ids.count(catch_id) > 1:
                fails.append(f'trophy catchId duplicated in client state {ids}')
            if not toast.get('toast'):
                fails.append(f'trophy toast missing for AnglerB catch {toast}')
            dev_id = (land_dev or {}).get('catch')
            if dev_id and dev_id in ids:
                fails.append(f'dev trophy leaked into normal client {ids}')

            shot = SHOT_DIR / 'n3_wg_coop_presence_reservoir_slimshi.png'
            await page.screenshot(path=str(shot), full_page=False)
            print(f'[SHOT] {shot}', flush=True)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    if page_errs:
        fails.append(f'console/page errors: {page_errs[:6]}')

    report = {'fails': fails, 'ok': not fails}
    (REPORT_DIR / 'coop_presence_qa_report_slimshi.json').write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8'
    )
    if fails:
        print(f'FAIL {len(fails)}', flush=True)
        for f in fails:
            print('  -', f, flush=True)
        return 1
    print('PASS coop_presence_qa 0 fails', flush=True)
    return 0


def parse_args(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8842/')
    return ap.parse_args(argv)


if __name__ == '__main__':
    os.environ.setdefault('PYTHONPYCACHEPREFIX', str(WORK / 'pycache_slimshi'))
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    args = parse_args(sys.argv[1:])
    raise SystemExit(asyncio.run(run(args.url)))
