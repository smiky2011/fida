#!/usr/bin/env python3
"""Adversarial red-team boot, curtain warmup, network blackhole & auth guard (real rAF, NEVER ?manual)."""
import argparse, asyncio, json, sys, time
from playwright.async_api import async_playwright

HARDWARE_ARGS = ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=metal']
SWIFTSHADER_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


async def launch_browser(p):
    try:
        b = await p.chromium.launch(channel='chrome', args=HARDWARE_ARGS)
    except Exception as exc:
        raise RuntimeError(f'Failed to launch Chrome Metal WebGL browser: {exc}') from exc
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
    if ok:
        return b
    await b.close()
    raise RuntimeError('Chrome launched but did not expose hardware WebGL2')


async def new_case_page(browser, init_script=None):
    ctx = await browser.new_context(viewport={'width': 1180, 'height': 740})
    if init_script:
        await ctx.add_init_script(init_script)
    page, errs = await ctx.new_page(), []
    page.set_default_timeout(15000)
    page.on('pageerror', lambda e: errs.append(str(e)[:320]))
    return ctx, page, errs


async def cancellable_delay(stop_evt, sec):
    try:
        await asyncio.wait_for(stop_evt.wait(), timeout=sec)
        return False
    except asyncio.TimeoutError:
        return not stop_evt.is_set()


async def wait_title_ready(page, max_ms=3500):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        st = await page.evaluate("""() => {
            const title = document.getElementById('title');
            if (!title) return null;
            const r = title.getBoundingClientRect(), cta = title.querySelector('.tp-cta, .tp-guest-btn');
            const cr = cta ? cta.getBoundingClientRect() : null, boot = document.getElementById('boot');
            const bootGone = !boot || boot.classList.contains('gone') || getComputedStyle(boot).pointerEvents === 'none';
            return {
                vis: r.width > 80 && r.height > 80 && getComputedStyle(title).visibility !== 'hidden',
                ctaOk: !!(cta && !cta.disabled && cr && cr.width > 40 && cr.height > 20),
                stubN: document.querySelectorAll('[data-boot-stub-slimshi]').length,
                bootGone, fida: !!(window.__fida && window.__fida.ui && window.__fida.game)
            };
        }""")
        if st and st['vis'] and st['ctaOk'] and st['fida'] and st['stubN'] == 0 and st['bootGone']:
            return (time.perf_counter() - t0) * 1000.0, st
        await asyncio.sleep(0.035)
    raise AssertionError(f'#title not ready/clickable within {max_ms}ms')


async def wait_curtain_exit(page, max_ms=14000):
    t0, saw_open = time.perf_counter(), False
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        st = await page.evaluate("""() => {
            const c = document.getElementById('curtain'), boot = document.getElementById('boot'), F = window.__fida;
            const bootGone = !boot || boot.classList.contains('gone') || getComputedStyle(boot).pointerEvents === 'none';
            return {
                on: !!(c && c.classList.contains('on')), state: F && F.game && F.game.state,
                spot: F && F.game && F.game.spotDef && F.game.spotDef.id, mode: F && F.game && F.game.modeId,
                bootGone, stubN: document.querySelectorAll('[data-boot-stub-slimshi]').length
            };
        }""")
        saw_open = saw_open or st['on']
        if st['state'] == 'play' and not st['on'] and st['bootGone'] and st['stubN'] == 0:
            return (time.perf_counter() - t0) * 1000.0, saw_open, st
        await asyncio.sleep(0.06)
    raise AssertionError(f'#curtain did not close into play within {max_ms}ms')


async def attack_1_cold_boot_speed_heartbeat(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    try:
        t0 = time.perf_counter()
        await page.goto(base_url, wait_until='commit')
        _, st = await wait_title_ready(page, max_ms=3500)
        title_ms = (time.perf_counter() - t0) * 1000.0
        assert title_ms <= 3500, f'Cold boot too slow: {title_ms:.0f}ms > 3500ms'
        raf_ticks = await page.evaluate("""() => new Promise((res) => {
            let n = 0; const s = performance.now();
            const tick = (t) => { n++; if (t - s >= 220) res(n); else requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
        })""")
        assert raf_ticks >= 4 and not errs, f'rAF={raf_ticks}, errs={errs}'
        return title_ms, f'titleMs={title_ms:.0f}ms, rAF={raf_ticks}/220ms, stub={st["stubN"]}, bootGone={st["bootGone"]}'
    finally:
        await page.close(); await ctx.close()


async def attack_2_quality_tiers_matrix(browser, base_url):
    tier_ms = {}
    for q in ('low', 'medium', 'high'):
        ctx, page, errs = await new_case_page(browser)
        try:
            t0 = time.perf_counter()
            await page.goto(f'{base_url}?q={q}', wait_until='commit')
            await wait_title_ready(page, max_ms=3500)
            tier_ms[q] = (time.perf_counter() - t0) * 1000.0
            actual_q = await page.evaluate('() => window.__fida.engine.quality.name')
            assert actual_q == q and not errs, f'q={q} got {actual_q}, errs={errs}'
        finally:
            await page.close(); await ctx.close()
    return sum(tier_ms.values()) / 3.0, ', '.join(f'{k}={v:.0f}ms' for k, v in tier_ms.items())


async def attack_3_curtain_progress_moving(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    try:
        await page.goto(base_url, wait_until='commit')
        await wait_title_ready(page, max_ms=3500)
        await asyncio.sleep(0.16)
        t0, widths, fish_vals = time.perf_counter(), [], []
        await page.evaluate("() => { window.__fida.ui.go('reservoir', 'tai'); }")
        while (time.perf_counter() - t0) < 14.0:
            snap = await page.evaluate("""() => {
                const c = document.getElementById('curtain'), bar = c && c.querySelector('.curtain-bar i');
                const fv = c && c.querySelector('.fishloader-value');
                return {
                    on: !!(c && c.classList.contains('on')), w: bar ? parseFloat(bar.style.width || '0') : null,
                    fv: fv ? fv.textContent.trim() : null, state: window.__fida && window.__fida.game.state
                };
            }""")
            if snap['on'] and snap['w'] is not None:
                widths.append(snap['w'])
                if snap['fv']: fish_vals.append(snap['fv'])
            elif widths and not snap['on'] and snap['state'] == 'play':
                break
            await asyncio.sleep(0.1)
        curtain_ms = (time.perf_counter() - t0) * 1000.0
        assert curtain_ms <= 14000 and len(widths) >= 2 and max(widths) - min(widths) >= 12.0, f'ms={curtain_ms:.0f}, w={widths}'
        assert all(b + 0.2 >= a for a, b in zip(widths, widths[1:])), f'Non-monotonic: {widths}'
        st = await page.evaluate('() => ({ on: document.getElementById("curtain").classList.contains("on"), s: window.__fida.game.state })')
        assert not st['on'] and st['s'] == 'play' and not errs, f'st={st}, errs={errs}'
        fl = f', fishloader={fish_vals[0]}->{fish_vals[-1]}' if fish_vals else ''
        return curtain_ms, f'curtainMs={curtain_ms:.0f}ms, samples={len(widths)} ({widths[0]:.1f}%->{widths[-1]:.1f}%){fl}'
    finally:
        await page.close(); await ctx.close()


async def attack_4_hostile_network_blackhole(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    counts, stop_evt = {'404': 0, 'delay': 0, 'abort': 0}, asyncio.Event()

    async def hostile_route(route):
        url = route.request.url
        try:
            if stop_evt.is_set(): return
            if '/custom_slimshi/' in url and url.endswith('.jpg') and counts['404'] < 2:
                counts['404'] += 1; await route.fulfill(status=404, body='missing'); return
            if ('/scans_slimshi/' in url or '/custom_slimshi/' in url) and counts['delay'] < 2:
                counts['delay'] += 1
                if await cancellable_delay(stop_evt, 2.0): await route.continue_()
                return
            if '/custom_slimshi/' in url and (url.endswith('.jpg') or url.endswith('.png')) and counts['abort'] < 1:
                counts['abort'] += 1
                if await cancellable_delay(stop_evt, 4.0): await route.abort('timedout')
                return
            await route.continue_()
        except Exception:
            pass

    try:
        await ctx.route('**/assets_slimshi/**', hostile_route)
        t0 = time.perf_counter()
        await page.goto(base_url, wait_until='commit')
        title_ms, _ = await wait_title_ready(page, max_ms=3500)
        await page.evaluate("() => { window.__fida.ui.go('ditch', 'tai'); }")
        curtain_ms, _, st = await wait_curtain_exit(page, max_ms=14000)
        assert st['state'] == 'play' and st['spot'] == 'ditch' and not errs, f'st={st}, errs={errs}'
        return (time.perf_counter() - t0) * 1000.0, f'title={title_ms:.0f}ms, go={curtain_ms:.0f}ms, faults={counts}'
    finally:
        stop_evt.set(); await asyncio.sleep(0.02)
        await ctx.unroute_all(behavior='ignoreErrors'); await page.close(); await ctx.close()


async def attack_5_hung_api_and_login_progress(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    login_calls, stop_evt = 0, asyncio.Event()

    async def api_route(route):
        nonlocal login_calls
        url = route.request.url
        try:
            if stop_evt.is_set(): return
            if '/api/ping' in url:
                if await cancellable_delay(stop_evt, 4.0):
                    await route.fulfill(status=200, content_type='application/json', body='{"ok":true,"online":true,"user":null}')
            elif '/api/login' in url:
                login_calls += 1
                if await cancellable_delay(stop_evt, 2.2 if login_calls == 1 else 0.25):
                    code, err = (503, 'db_error') if login_calls == 1 else (400, 'wrong')
                    await route.fulfill(status=code, content_type='application/json', body=json.dumps({'ok': False, 'error': err, 'msg': 'mock'}))
            else:
                await route.fulfill(status=200, content_type='application/json', body='{"ok":true}')
        except Exception:
            pass

    try:
        await ctx.route('**/api/**', api_route)
        t0 = time.perf_counter()
        await page.goto(base_url, wait_until='commit')
        await wait_title_ready(page, max_ms=3500)
        title_ms = (time.perf_counter() - t0) * 1000.0
        await page.wait_for_selector('#title-auth .tp-form input[type="text"]', timeout=3000)
        await page.fill('#title-auth .tp-form input[type="text"]', 'redteam_angler')
        await page.fill('#title-auth .tp-form input[type="password"]', 'pass1234')
        await page.click('#title-auth .tp-form .tp-cta')
        await asyncio.sleep(0.20)
        p200 = await page.evaluate("""() => {
            const el = document.querySelector('#title-auth .tp-form .so-auth-prog .so-ap-fill');
            const r = document.querySelector('#title-auth .tp-form .so-auth-prog')?.getBoundingClientRect();
            return el && r ? { vis: r.width > 40 && r.height > 10, s: parseFloat(el.style.getPropertyValue('--ap-scale') || '0') } : null;
        }""")
        assert p200 and p200['vis'], f'Login progress not visible at 200ms: {p200}'
        await asyncio.sleep(1.20)
        p1400 = await page.evaluate("() => parseFloat(document.querySelector('#title-auth .tp-form .so-auth-prog .so-ap-fill')?.style.getPropertyValue('--ap-scale') || '0')")
        assert p1400 > p200['s'] + 0.03, f'Login progress stalled: {p200["s"]:.3f} -> {p1400:.3f}'
        unlocked = False
        for _ in range(50):
            if await page.evaluate("() => { const b = document.querySelector('#title-auth .tp-form .tp-cta'), i = document.querySelector('#title-auth .tp-form input[type=\"text\"]'); return b ? (!b.disabled && !b.classList.contains('is-busy') && !(i && i.readOnly)) : false; }"):
                unlocked = True; break
            await asyncio.sleep(0.1)
        assert unlocked and not errs, f'unlocked={unlocked}, errs={errs}'
        return (time.perf_counter() - t0) * 1000.0, f'title={title_ms:.0f}ms (ping=4000ms), prog={p200["s"]*100:.1f}%->{p1400*100:.1f}%, calls={login_calls}'
    finally:
        stop_evt.set(); await asyncio.sleep(0.02)
        await ctx.unroute_all(behavior='ignoreErrors'); await page.close(); await ctx.close()


async def attack_6_slow_30hz_gpu_simulation(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    try:
        await page.goto(base_url, wait_until='commit')
        await wait_title_ready(page, max_ms=3500)
        await page.evaluate("""() => {
            let lastTs = -1; const orig = window.requestAnimationFrame.bind(window);
            window.requestAnimationFrame = (cb) => orig((ts) => {
                const c = document.getElementById('curtain');
                if (ts !== lastTs && c && c.classList.contains('on')) {
                    lastTs = ts; const end = performance.now() + 32; while (performance.now() < end) {}
                }
                return cb(ts);
            });
            window.__fida.ui.go('ditch', 'tai');
        }""")
        curtain_ms, saw_open, st = await wait_curtain_exit(page, max_ms=14000)
        assert saw_open and st['state'] == 'play' and st['spot'] == 'ditch' and not errs, f'st={st}, errs={errs}'
        return curtain_ms, f'curtainExit={curtain_ms:.0f}ms under 32ms/rAF throttle'
    finally:
        await page.close(); await ctx.close()


async def attack_7_corrupt_storage_and_spam_go(browser, base_url):
    seed = """try {
        localStorage.setItem('fida_corrupt_blob_slimshi', '{{broken_json');
        localStorage.setItem('fida_auth_session_slimshi_v1', '{not_valid_json');
        localStorage.setItem('fida_profile_slimshi_v1', JSON.stringify({ v: 1, lastSpot: '__bad__', lastMode: '__bad__', coins: 700 }));
    } catch (_) {}"""
    ctx, page, errs = await new_case_page(browser, init_script=seed)
    try:
        await page.goto(base_url, wait_until='commit')
        await wait_title_ready(page, max_ms=3500)
        t0 = time.perf_counter()
        for spot, mode, wait_s in (('reservoir', 'tai', 0.12), ('stream', 'fly', 0.12), ('ditch', 'tai', 0.0)):
            await page.evaluate(f"() => {{ window.__fida.ui.go('{spot}', '{mode}'); }}")
            if wait_s: await asyncio.sleep(wait_s)
        curtain_ms, _, st = await wait_curtain_exit(page, max_ms=14000)
        assert st['spot'] == 'ditch' and st['state'] == 'play' and not errs, f'st={st}, errs={errs}'
        return (time.perf_counter() - t0) * 1000.0, f'settledSpot={st["spot"]}, curtainMs={curtain_ms:.0f}ms'
    finally:
        await page.close(); await ctx.close()


async def attack_8_direct_go_and_dev_deeplink(browser, base_url):
    ctx, page, errs = await new_case_page(browser)
    try:
        t0 = time.perf_counter()
        await page.goto(f'{base_url}?go=1&spot=ditch&mode=tai&dev=1', wait_until='commit')
        _, _, st = await wait_curtain_exit(page, max_ms=14000)
        total_ms = (time.perf_counter() - t0) * 1000.0
        assert st['state'] == 'play' and st['spot'] == 'ditch' and st['mode'] == 'tai' and not errs, f'st={st}, errs={errs}'
        return total_ms, f'playMs={total_ms:.0f}ms, spot={st["spot"]}, mode={st["mode"]}'
    finally:
        await page.close(); await ctx.close()


ATTACKS = [
    ('1_cold_boot_speed_heartbeat', attack_1_cold_boot_speed_heartbeat),
    ('2_quality_tiers_matrix', attack_2_quality_tiers_matrix),
    ('3_curtain_progress_moving', attack_3_curtain_progress_moving),
    ('4_hostile_network_blackhole', attack_4_hostile_network_blackhole),
    ('5_hung_api_and_login_progress', attack_5_hung_api_and_login_progress),
    ('6_slow_30hz_gpu_simulation', attack_6_slow_30hz_gpu_simulation),
    ('7_corrupt_storage_and_spam_go', attack_7_corrupt_storage_and_spam_go),
    ('8_direct_go_and_dev_deeplink', attack_8_direct_go_and_dev_deeplink),
]


async def run_all(base_url):
    base, results = base_url.rstrip('/') + '/', []
    async with async_playwright() as p:
        browser = await launch_browser(p)
        try:
            for name, fn in ATTACKS:
                t_start = time.perf_counter()
                last_exc = None
                for attempt in (1, 2):
                    try:
                        ms, detail = await fn(browser, base)
                        print(f'[PASS] {name:<32} ({ms:6.0f}ms) | {detail}', flush=True)
                        results.append(True)
                        last_exc = None
                        break
                    except Exception as exc:
                        last_exc = exc
                        closed = 'TargetClosed' in type(exc).__name__ or 'TargetClosed' in str(exc) or 'has been closed' in str(exc)
                        if attempt == 1 and closed:
                            print(f'[retry] {name} after {type(exc).__name__}', flush=True)
                            try:
                                await browser.close()
                            except Exception:
                                pass
                            browser = await launch_browser(p)
                            continue
                        print(f'[FAIL] {name:<32} ({(time.perf_counter()-t_start)*1000:6.0f}ms) | {exc}', flush=True)
                        results.append(False)
                        break
        finally:
            try:
                await browser.close()
            except Exception:
                pass
    passed = sum(results)
    print(f'\n=== ADVERSARIAL BOOT GUARD SUMMARY: {passed}/{len(ATTACKS)} PASSED ===', flush=True)
    return 0 if passed == len(ATTACKS) else 1


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Fida adversarial boot & curtain guard')
    ap.add_argument('pos_url', nargs='?', default=None)
    ap.add_argument('--url', default='http://127.0.0.1:8820/')
    a = ap.parse_args()
    sys.exit(asyncio.run(run_all(a.pos_url or a.url)))
