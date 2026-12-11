#!/usr/bin/env python3
"""SW v26 pre-launch compliance, legal pages, CADPA modal, portal SDK and pack-target QA."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.async_api import async_playwright
import asyncio

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'tools_slimshi'
WORK = ROOT / 'tmp_work_slimshi'
PACK_ROOT = WORK / 'w26_prelaunch_slimshi'
SHOT_CADPA = WORK / 'n3_wd_cadpa_and_legal_slimshi.png'
SHOT_SHEET = WORK / 'n3_wd_store_capsules_sheet_slimshi.png'
HARDWARE_ARGS = [
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    '--use-gl=angle',
    '--use-angle=metal',
]
BOOT_MS = 9000
LEGAL = (
    ('privacy_slimshi.html', ('隐私', 'Privacy', '不出售', 'never sell', 'GDPR', 'PIPL', 'localStorage')),
    ('terms_slimshi.html', ('用户协议', 'Terms', '赌博', 'lootbox', '现金', 'cash-out')),
    ('refund_slimshi.html', ('退款', 'Refund', '14', 'Paddle', 'Steam', 'Stripe')),
)
CN_NEED = ('隐私', '适龄', '数据')
EN_NEED = ('Privacy', 'personal', 'delete')


def with_query(url: str, **kv) -> str:
    base = url.strip()
    if not base.endswith('/') and '?' not in base:
        base += '/'
    joiner = '&' if '?' in base else '?'
    return base + joiner + '&'.join(f'{k}={v}' for k, v in kv.items())


def fetch(url: str, timeout: float = 8.0) -> tuple[int, str, str]:
    req = urllib.request.Request(url, headers={'Accept': 'text/html'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        ctype = resp.headers.get('Content-Type', '')
        body = resp.read().decode('utf-8', errors='replace')
        return resp.status, ctype, body


async def launch_browser(p):
    b = await p.chromium.launch(channel='chrome', args=HARDWARE_ARGS)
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
            return !!(F && F.ui && vis && bootGone);
        }""")
        if ok:
            return True
        await page.wait_for_timeout(120)
    return False


async def wait_play(page, max_ms=20000):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        st = await page.evaluate("""() => {
            const F = window.__fida;
            return F && F.game ? F.game.state : '';
        }""")
        if st == 'play':
            return True
        await page.wait_for_timeout(200)
    return False


def run_pack(target: str, out_dir: Path) -> dict:
    if out_dir.exists():
        subprocess.run([sys.executable, '-c',
                        'import shutil,sys; shutil.rmtree(sys.argv[1], ignore_errors=True)', str(out_dir)],
                       check=False)
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(TOOLS / 'pack_slimshi.py'), str(out_dir), '--no-zip', '--target', target]
    env = os.environ.copy()
    env['PYTHONPYCACHEPREFIX'] = str(PACK_ROOT / 'pycache_slimshi')
    r = subprocess.run(cmd, cwd=str(ROOT), env=env, capture_output=True, text=True)
    report_path = out_dir / 'pack_report_slimshi.json'
    report = json.loads(report_path.read_text()) if report_path.is_file() else {}
    return {
        'code': r.returncode,
        'stdout': r.stdout[-4000:],
        'stderr': r.stderr[-2000:],
        'report': report,
        'missing': report.get('missing_assets') or [],
        'files': report.get('files'),
        'bytes': report.get('bytes'),
        'limits': report.get('limits') or {},
    }


async def main_async(url: str) -> int:
    fails = []
    notes = []
    PACK_ROOT.mkdir(parents=True, exist_ok=True)

    base = url.rstrip('/')
    for name, needles in LEGAL:
        page_url = f'{base}/{name}'
        try:
            status, ctype, body = fetch(page_url)
        except Exception as e:
            fails.append(f'LEGAL {name} fetch: {e}')
            continue
        if status != 200:
            fails.append(f'LEGAL {name} status={status}')
        if 'html' not in ctype.lower() and not body.lstrip().lower().startswith('<!doctype html'):
            fails.append(f'LEGAL {name} content-type={ctype!r}')
        zh_ok = any(n in body for n in CN_NEED) or any('\u4e00' <= ch <= '\u9fff' for ch in body)
        en_ok = any(n.lower() in body.lower() for n in EN_NEED)
        if not zh_ok or not en_ok:
            fails.append(f'LEGAL {name} missing bilingual disclosure zh={zh_ok} en={en_ok}')
        for n in needles:
            if n.lower() not in body.lower() and n not in body:
                fails.append(f'LEGAL {name} missing {n!r}')
        notes.append(f'LEGAL {name} 200 ok ({len(body)} chars)')

    env = os.environ.copy()
    env['PYTHONPYCACHEPREFIX'] = str(PACK_ROOT / 'pycache_slimshi')
    cap = subprocess.run([sys.executable, str(TOOLS / 'export_store_capsules_slimshi.py')],
                         cwd=str(ROOT), env=env, capture_output=True, text=True)
    if cap.returncode != 0:
        fails.append(f'capsules export: {cap.stderr[-500:] or cap.stdout[-500:]}')
    elif not SHOT_SHEET.is_file():
        fails.append('store capsule sheet PNG missing')
    else:
        notes.append(f'capsules sheet {SHOT_SHEET.stat().st_size} bytes')

    webp = subprocess.run([sys.executable, str(TOOLS / 'optimize_assets_webp_slimshi.py')],
                          cwd=str(ROOT), env=env, capture_output=True, text=True)
    if webp.returncode != 0:
        fails.append(f'webp audit: {webp.stderr[-400:]}')
    else:
        notes.append(webp.stdout.strip().splitlines()[-3] if webp.stdout.strip() else 'webp ok')

    for target in ('crazygames', 'itch', 'steam'):
        out = PACK_ROOT / f'pack_{target}_slimshi'
        result = run_pack(target, out)
        if result['code'] != 0:
            fails.append(f'pack --target {target} exit={result["code"]} missing={len(result["missing"])} {result["stderr"][-300:]}')
            continue
        if result['missing']:
            fails.append(f'pack --target {target} missing {result["missing"][:5]}')
        dest = Path(result['report'].get('dest') or (out / 'fida_slimshi'))
        page = dest / 'index.html'
        if target in ('crazygames', 'poki'):
            html = page.read_text(encoding='utf-8') if page.is_file() else ''
            if 'crazygames-sdk' not in html and target == 'crazygames':
                fails.append('crazygames pack missing official SDK script tag')
            nfiles = result['files'] or 0
            if nfiles >= 1500:
                fails.append(f'crazygames file count {nfiles} >= 1500')
            notes.append(f'pack {target}: files={nfiles} bytes={result["bytes"]} sdk_ok={("crazygames-sdk" in html)}')
        if target == 'itch':
            for legal in ('privacy_slimshi.html', 'terms_slimshi.html', 'refund_slimshi.html'):
                if not (dest / legal).is_file():
                    fails.append(f'itch pack missing {legal}')
        if target == 'steam':
            wrap = out / 'steam_wrapper_slimshi'
            if not (wrap / 'package.json').is_file() or not (wrap / 'electron_main_slimshi.js').is_file():
                fails.append('steam wrapper missing package.json or electron_main_slimshi.js')
            else:
                notes.append('steam wrapper ok')

    init_script = """
    window.CrazyGames = {
      SDK: {
        environment: 'local',
        init: async () => {},
        game: {
          gameplayStart() { window.__qaCgStart = (window.__qaCgStart || 0) + 1; },
          gameplayStop() { window.__qaCgStop = (window.__qaCgStop || 0) + 1; },
          happytime() { window.__qaHappy = (window.__qaHappy || 0) + 1; }
        },
        ad: {
          requestAd(kind, cb) {
            window.__qaAdKind = kind;
            if (cb && cb.adStarted) cb.adStarted();
            setTimeout(() => { if (cb && cb.adFinished) cb.adFinished(); }, 280);
          }
        }
      }
    };
    """

    async with async_playwright() as p:
        browser = await launch_browser(p)
        try:
            context = await browser.new_context(viewport={'width': 1440, 'height': 900})
            await context.add_init_script(init_script)
            page = await context.new_page()
            await page.goto(with_query(url, **{'dev': '1', 'probe': '1', 'portal': 'crazygames', 'q': 'low'}),
                            wait_until='domcontentloaded', timeout=30000)
            if not await wait_title_ready(page):
                fails.append('title did not become ready')
            else:
                chips = await page.evaluate("""() => {
                    const cadpa = document.getElementById('title-cadpa-slimshi');
                    const legal = document.getElementById('title-legal-trigger-slimshi');
                    const cta = document.querySelector('.tp-cta');
                    const hit = (el) => {
                      if (!el) return null;
                      const r = el.getBoundingClientRect();
                      return { w: r.width, h: r.height, x: r.x, y: r.y, t: (el.innerText || '').trim() };
                    };
                    return { cadpa: hit(cadpa), legal: hit(legal), cta: hit(cta),
                             portal: !!(window.__fida && window.__fida.portal) };
                }""")
                if not chips.get('cadpa') or chips['cadpa']['h'] < 26 or chips['cadpa']['w'] < 28:
                    fails.append(f'title CADPA chip too small or missing: {chips.get("cadpa")}')
                if not chips.get('legal') or chips['legal']['h'] < 26:
                    fails.append(f'title legal trigger missing/small: {chips.get("legal")}')
                if chips.get('cadpa') and chips.get('cta'):
                    a, b = chips['cadpa'], chips['cta']
                    overlap = not (a['x'] + a['w'] <= b['x'] or b['x'] + b['w'] <= a['x']
                                   or a['y'] + a['h'] <= b['y'] or b['y'] + b['h'] <= a['y'])
                    if overlap:
                        fails.append('title CADPA chip overlaps .tp-cta')
                cadpa_btn = page.locator('#title-cadpa-slimshi')
                if await cadpa_btn.count():
                    await cadpa_btn.click()
                    await page.wait_for_timeout(350)
                    opened = await page.evaluate("""() => !!document.getElementById('cadpa-age-modal-slimshi')""")
                    if not opened:
                        fails.append('CADPA modal did not open from #title')
                    else:
                        await page.screenshot(path=str(SHOT_CADPA), full_page=False)
                        close = page.locator('#cadpa-age-modal-slimshi').locator('xpath=../button[contains(@class,"x")] | xpath=preceding-sibling::button | xpath=..').locator('.x')
                        if await page.locator('.modal .x').count():
                            await page.locator('.modal .x').last.click()
                            await page.wait_for_timeout(250)
                        closed = await page.evaluate("""() => !document.getElementById('cadpa-age-modal-slimshi')""")
                        if not closed:
                            await page.evaluate("""() => { const x = document.querySelector('.modal .x'); if (x) x.click(); }""")
                            await page.wait_for_timeout(200)
                            closed = await page.evaluate("""() => !document.getElementById('cadpa-age-modal-slimshi')""")
                        if not closed:
                            fails.append('CADPA modal did not close')
                        else:
                            notes.append('CADPA open/close ok')
                else:
                    fails.append('#title-cadpa-slimshi not in DOM')

                portal = await page.evaluate("""() => {
                    const p = window.__fida && window.__fida.portal;
                    return p ? { kind: p.kind, inited: p.inited, playing: p.playing, adMuted: p.adMuted } : null;
                }""")
                if not portal:
                    fails.append('window.__fida.portal missing')
                else:
                    notes.append(f'portal {portal}')

                await page.evaluate("""() => {
                    const F = window.__fida;
                    if (F && F.ui && F.ui.go) F.ui.go('reservoir', 'tai');
                }""")
                play_ok = await wait_play(page, 22000)
                if not play_ok:
                    fails.append('did not reach game.state play for portal lifecycle')
                else:
                    await page.wait_for_timeout(700)
                    started = await page.evaluate("""() => window.__qaCgStart || 0""")
                    if started < 1:
                        fails.append(f'CrazyGames gameplayStart not fired (count={started})')
                    await page.evaluate("""() => { const F = window.__fida; if (F && F.ui && F.ui.settings) F.ui.settings(); }""")
                    await page.wait_for_timeout(900)
                    stopped = await page.evaluate("""() => window.__qaCgStop || 0""")
                    playing = await page.evaluate("""() => window.__fida.portal && window.__fida.portal.playing""")
                    if stopped < 1 and playing:
                        fails.append(f'gameplayStop not fired on modal (stop={stopped} playing={playing})')
                    else:
                        notes.append(f'gameplay start={started} stop={stopped}')
                    settings_legal = await page.evaluate("""() => !!document.getElementById('settings-legal-slimshi')""")
                    if not settings_legal:
                        fails.append('#settings legal footer missing')
                    await page.evaluate("""() => { const x = document.querySelector('.modal .x'); if (x) x.click(); }""")
                    await page.wait_for_timeout(400)

                    mute_probe = await page.evaluate("""async () => {
                        const p = window.__fida.portal;
                        const ctxWrap = window.__fida && window.__fida.sfx;
                        const before = { adMuted: p.adMuted };
                        const pending = p.requestRewardedAd({ reason: 'qa' });
                        await new Promise(r => setTimeout(r, 40));
                        const mid = { adMuted: p.adMuted };
                        const ok = await pending;
                        const after = { adMuted: p.adMuted };
                        return { before, mid, after, ok };
                    }""")
                    if not mute_probe.get('mid', {}).get('adMuted'):
                        fails.append(f'requestRewardedAd did not mute mid-ad: {mute_probe}')
                    if mute_probe.get('after', {}).get('adMuted'):
                        fails.append(f'requestRewardedAd did not restore mute: {mute_probe}')
                    if mute_probe.get('ok') is not True:
                        fails.append(f'requestRewardedAd did not resolve true: {mute_probe}')
                    else:
                        notes.append('rewarded ad mute/restore ok')

            for vw, vh in ((360, 640), (667, 375), (768, 1024)):
                await page.set_viewport_size({'width': vw, 'height': vh})
                await page.evaluate("""() => { const F = window.__fida; if (F && F.ui && F.ui.title) F.ui.title(); }""")
                await page.wait_for_timeout(280)
                hit = await page.evaluate("""() => {
                    const cadpa = document.getElementById('title-cadpa-slimshi');
                    const legal = document.getElementById('title-legal-trigger-slimshi');
                    const cta = document.querySelector('.tp-cta');
                    const box = (el) => {
                      if (!el) return null;
                      const r = el.getBoundingClientRect();
                      const cx = r.x + r.width/2, cy = r.y + r.height/2;
                      const top = document.elementFromPoint(cx, cy);
                      return { w: r.width, h: r.height, vis: r.width > 2 && r.height >= 26,
                               occluded: !!(top && el !== top && !el.contains(top) && !top.contains(el)) };
                    };
                    return { cadpa: box(cadpa), legal: box(legal), cta: box(cta) };
                }""")
                for key in ('cadpa', 'legal'):
                    info = hit.get(key)
                    if not info or not info.get('vis'):
                        fails.append(f'{vw}x{vh} {key} not visible/too small: {info}')
                    elif info.get('occluded'):
                        fails.append(f'{vw}x{vh} {key} occluded')
        finally:
            await browser.close()

    report = {'fails': fails, 'notes': notes}
    (PACK_ROOT / 'prelaunch_report_slimshi.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'fails={len(fails)}')
    for f in fails:
        print('FAIL', f)
    for n in notes:
        print('NOTE', n)
    return 1 if fails else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8838/')
    A = ap.parse_args()
    return asyncio.run(main_async(A.url))


if __name__ == '__main__':
    raise SystemExit(main())
