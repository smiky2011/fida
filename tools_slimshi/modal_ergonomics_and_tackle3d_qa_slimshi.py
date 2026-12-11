#!/usr/bin/env python3
"""SW v31 secondary-modal ergonomics, instant search, and 3D lure/float QA.

Isolated Chrome (never cursor-ide-browser). Never writes /tmp. Stop only the
caller-owned server PID — this script does not kill port 8820.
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
REPORT_DIR = WORK / 'w31_modal_tackle_slimshi'
SHOT_NAME = 'n3_wh_modal_search_and_lure3d_slimshi.png'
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
    (1440, 900),
    (960, 600),
    (390, 844),
    (844, 390),
)
PELAGIC_IDS = (
    'bluefin', 'marlin', 'skipjack', 'hairtail', 'mackerel',
    'yellowtail', 'sardine', 'horsemackerel', 'seabass', 'seabream',
)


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
    await settle(page, 240)


async def close_modals(page):
    await page.evaluate("""() => {
        const F = window.__fida;
        if (F && F.ui && typeof F.ui.jumpTo === 'function') {
          try { F.ui.jumpTo('hud'); } catch (e) {}
        }
        document.querySelectorAll('#ui .modal, .modal').forEach((m) => {
            const x = m.querySelector('.x, button.x, [aria-label="close"]');
            if (x) { try { x.click(); } catch (e) {} }
            else m.remove();
        });
        if (F && F.ui) F.ui.modalOpen = false;
        if (F && F.game) { F.game.uiBlock = false; F.game.paused = false; }
        const overlay = document.getElementById('w31-tackle-showcase-slimshi');
        if (overlay) overlay.remove();
    }""")
    await settle(page, 80)


async def wait_sel(page, sel, max_ms=6000):
    t0 = time.perf_counter()
    while (time.perf_counter() - t0) * 1000.0 < max_ms:
        ok = await page.evaluate("(s) => !!document.querySelector(s)", sel)
        if ok:
            return True
        await asyncio.sleep(0.04)
    raise AssertionError(f'{sel} not found within {max_ms}ms')


async def type_search(page, sel, text):
    await page.evaluate("""([sel, text]) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error('missing ' + sel);
        el.focus();
        el.value = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }""", [sel, text])
    await settle(page, 60)


async def click_sel(page, sel):
    await page.evaluate("""(sel) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error('missing ' + sel);
        el.click();
    }""", sel)
    await settle(page, 80)


def record(fails, warns, kind, msg):
    row = {'kind': kind, 'msg': msg}
    if kind == 'fail':
        fails.append(row)
        print(f'[FAIL] {msg}', flush=True)
    else:
        warns.append(row)
        print(f'[WARN] {msg}', flush=True)


async def test_dex_search(page, fails, warns):
    await close_modals(page)
    await page.evaluate("""() => {
        const F = window.__fida;
        if (F && F.ui && typeof F.ui.dex === 'function') F.ui.dex();
    }""")
    await wait_sel(page, '#dex-search-slimshi')
    await settle(page, 200)

    inp = await page.evaluate("""() => {
        const el = document.getElementById('dex-search-slimshi');
        const cs = getComputedStyle(el);
        return {
            ph: el.getAttribute('placeholder') || '',
            h: el.getBoundingClientRect().height,
            fs: parseFloat(cs.fontSize)
        };
    }""")
    if '搜鱼名' not in (inp.get('ph') or '') and 'Search fish' not in (inp.get('ph') or ''):
        record(fails, warns, 'fail', f'dex search placeholder mismatch: {inp.get("ph")!r}')
    if (inp.get('h') or 0) < 31:
        record(fails, warns, 'fail', f'dex search min-height {inp.get("h"):.1f}px < 32')
    if (inp.get('fs') or 0) < 12.5:
        record(fails, warns, 'fail', f'dex search font-size {inp.get("fs"):.1f}px < 13')

    await type_search(page, '#dex-search-slimshi', '翘嘴')
    await settle(page, 80)
    qiaozui = await page.evaluate("""() => {
        const cards = [...document.querySelectorAll('#dex .dg-card')].filter((c) => c.offsetParent !== null);
        const ids = cards.map((c) => c.getAttribute('data-species-id') || '');
        const texts = cards.map((c) => (c.textContent || ''));
        const clear = document.getElementById('dex-search-clear-slimshi');
        const cr = clear ? clear.getBoundingClientRect() : { width: 0, height: 0 };
        const hidden = !clear || clear.hasAttribute('hidden') || getComputedStyle(clear).display === 'none';
        const detail = (document.querySelector('#dex .dg-detail') || {}).textContent || '';
        const jumps = [...document.querySelectorAll('#dex .fida-wf-dex-acts button, #dex .fida-wf-ctx')].map((b) => (b.textContent || '').trim());
        return { n: cards.length, ids, hit: ids.includes('culter') || texts.some((t) => t.includes('翘嘴')),
                 clearHidden: hidden, cw: cr.width, ch: cr.height, detail, jumps };
    }""")
    if not qiaozui.get('hit'):
        record(fails, warns, 'fail', f'翘嘴 search missed culter ids={qiaozui.get("ids")}')
    if qiaozui.get('clearHidden'):
        record(fails, warns, 'fail', 'dex clear [×] hidden while query is non-empty')
    if (qiaozui.get('cw') or 0) < 28 or (qiaozui.get('ch') or 0) < 28:
        record(fails, warns, 'fail', f'dex clear [×] size {qiaozui.get("cw"):.1f}×{qiaozui.get("ch"):.1f} < 28×28')
    if qiaozui.get('n', 0) < 1:
        record(fails, warns, 'fail', '翘嘴 search returned 0 cards')
    jump_txt = ' '.join(qiaozui.get('jumps') or [])
    if '前往高发钓场' not in jump_txt and 'Go to prime' not in jump_txt:
        record(fails, warns, 'fail', f'dex detail missing 前往高发钓场 jumps={qiaozui.get("jumps")}')
    if '配对口钓具' not in jump_txt and 'Match tackle' not in jump_txt:
        record(fails, warns, 'fail', f'dex detail missing 配对口钓具 jumps={qiaozui.get("jumps")}')

    await type_search(page, '#dex-search-slimshi', '远海')
    await settle(page, 80)
    yuanhai = await page.evaluate("""(pelagic) => {
        const cards = [...document.querySelectorAll('#dex .dg-card')].filter((c) => c.offsetParent !== null);
        const ids = cards.map((c) => c.getAttribute('data-species-id') || '');
        const hit = pelagic.filter((id) => ids.includes(id));
        return { n: cards.length, ids, hit };
    }""", list(PELAGIC_IDS))
    if len(yuanhai.get('hit') or []) < 3:
        record(fails, warns, 'fail', f'远海 search missed pelagics hit={yuanhai.get("hit")} n={yuanhai.get("n")}')

    await click_sel(page, '#dex-search-clear-slimshi')
    await settle(page, 120)
    restored = await page.evaluate("""() => {
        const cards = [...document.querySelectorAll('#dex .dg-card')].filter((c) => c.offsetParent !== null);
        const clear = document.getElementById('dex-search-clear-slimshi');
        const hidden = !clear || clear.hasAttribute('hidden') || getComputedStyle(clear).display === 'none';
        const q = (document.getElementById('dex-search-slimshi') || {}).value || '';
        return { n: cards.length, hidden, q };
    }""")
    if restored.get('n', 0) < 41:
        record(fails, warns, 'fail', f'dex clear did not restore 41 species (got {restored.get("n")})')
    if not restored.get('hidden'):
        record(fails, warns, 'fail', 'dex clear [×] still visible after empty query')
    print(f'[OK] dex search 翘嘴/远海/clear n41={restored.get("n")}', flush=True)


async def test_armory_search(page, fails, warns):
    await close_modals(page)
    await page.evaluate("""() => {
        const F = window.__fida;
        if (F && F.ui && typeof F.ui.armory === 'function') F.ui.armory('mine', 'all');
    }""")
    await wait_sel(page, '#armory-search-slimshi')
    await settle(page, 280)

    meta = await page.evaluate("""() => {
        const el = document.getElementById('armory-search-slimshi');
        const cs = getComputedStyle(el);
        return { ph: el.getAttribute('placeholder') || '', h: el.getBoundingClientRect().height, fs: parseFloat(cs.fontSize) };
    }""")
    if '搜竿' not in (meta.get('ph') or '') and 'Search rod' not in (meta.get('ph') or ''):
        record(fails, warns, 'fail', f'armory placeholder mismatch: {meta.get("ph")!r}')
    if (meta.get('h') or 0) < 31:
        record(fails, warns, 'fail', f'armory search min-height {meta.get("h"):.1f}px < 32')

    await type_search(page, '#armory-search-slimshi', '米诺')
    await settle(page, 360)
    minnow = await page.evaluate("""() => {
        const cards = [...document.querySelectorAll('#armory .arm-gear-card')].filter((c) => c.style.display !== 'none' && c.offsetParent !== null);
        const hay = cards.map((c) => (c.dataset.searchHay || c.textContent || '').toLowerCase());
        const hit = hay.some((t) => t.includes('米诺') || t.includes('minnow'));
        const clear = document.getElementById('armory-search-clear-slimshi');
        const cr = clear ? clear.getBoundingClientRect() : { width: 0, height: 0 };
        const hidden = !clear || clear.hasAttribute('hidden') || getComputedStyle(clear).display === 'none';
        return { n: cards.length, hit, hidden, cw: cr.width, ch: cr.height };
    }""")
    if not minnow.get('hit') or minnow.get('n', 0) < 1:
        record(fails, warns, 'fail', f'米诺 search missed minnow lure n={minnow.get("n")}')
    if minnow.get('hidden'):
        record(fails, warns, 'fail', 'armory clear [×] hidden while query is non-empty')
    if (minnow.get('cw') or 0) < 28 or (minnow.get('ch') or 0) < 28:
        record(fails, warns, 'fail', f'armory clear [×] size {minnow.get("cw"):.1f}×{minnow.get("ch"):.1f} < 28×28')

    before = minnow.get('n') or 0
    await click_sel(page, '#armory-search-clear-slimshi')
    await settle(page, 200)
    restored = await page.evaluate("""() => {
        const cards = [...document.querySelectorAll('#armory .arm-gear-card')].filter((c) => c.style.display !== 'none');
        const q = (document.getElementById('armory-search-slimshi') || {}).value || '';
        return { n: cards.length, q };
    }""")
    if restored.get('n', 0) <= before:
        record(fails, warns, 'fail', f'armory clear did not restore catalog (before={before} after={restored.get("n")})')
    if restored.get('q'):
        record(fails, warns, 'fail', 'armory search still has query after clear')
    print(f'[OK] armory search 米诺/clear before={before} after={restored.get("n")}', flush=True)


MODAL_OPENERS = (
    ('armory', "() => window.__fida.ui.armory('mine', 'all')", '#armory'),
    ('dex', "() => window.__fida.ui.dex()", '#dex'),
    ('spots', "() => window.__fida.ui.jumpTo('spots')", '#map .side'),
    ('wealth', "() => window.__fida.ui.openWealthHub('all')", '#wealth-hub-slimshi'),
    ('arena', "() => window.__fida.ui.openArena && window.__fida.ui.openArena()", '#arena-modal-slimshi'),
)


async def audit_modal_layout(page, name, sel, vw, vh, fails, warns):
    await wait_sel(page, sel, max_ms=8000)
    await settle(page, 160)
    info = await page.evaluate("""([sel, vw, vh]) => {
        const paper = document.querySelector(sel);
        if (!paper) return { missing: true };
        const pr = paper.getBoundingClientRect();
        const overflowX = Math.max(0, paper.scrollWidth - paper.clientWidth - 2);
        const bodySel = [
            '.arm-atelier-split', '.arm-scroll', '.dg-workspace', '.dg-gallery',
            '.wh-body', '.arena-body', '.arena-grid', '.arena-room-grid',
            '.arena-create-grid', '.so-body', '#map .side .scroll'
        ];
        let scrollH = 0, scrollSel = '';
        for (const s of bodySel) {
            const el = paper.querySelector(s) || (s.startsWith('#') ? document.querySelector(s) : null);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (r.height > scrollH) { scrollH = r.height; scrollSel = s; }
        }
        const titles = [];
        const tiny = [];
        const nodes = paper.querySelectorAll('h2, h3, .dg-card-badge, .arm-visual-pill, .arm-mpill-live, .wh-hot, button, span, small, p, b, em');
        for (const el of nodes) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') < 0.05) continue;
            const fs = parseFloat(cs.fontSize) || 0;
            const txt = (el.textContent || '').trim();
            if (!txt || fs < 1) continue;
            const tag = el.tagName;
            if ((tag === 'H2' || el.classList.contains('wh-title') || el.classList.contains('so-name')) && fs > 21.6) {
                titles.push({ tag, fs, txt: txt.slice(0, 24) });
            }
            const isBadge = el.matches('.dg-card-badge, .arm-visual-pill, .arm-mpill-live, .dg-card-rate, .wh-hot, .arena-badge, .dg-bait-chip .kind');
            if (isBadge && fs < 11.2 && fs > 0) {
                tiny.push({ cls: el.className, fs, txt: txt.slice(0, 18) });
            }
        }
        const ctrls = [];
        for (const el of paper.querySelectorAll('button, input, a')) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            if (el.classList.contains('sl-accent-dot')) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            if (r.width + 0.5 < 26 || r.height + 0.5 < 26) {
                ctrls.push({ tag: el.tagName, w: r.width, h: r.height, txt: (el.textContent || el.id || el.className || '').trim().slice(0, 24) });
            }
        }
        return {
            missing: false,
            overflowX,
            paperH: pr.height,
            scrollH,
            scrollSel,
            ratio: scrollH / Math.max(1, vh),
            titles,
            tiny: tiny.slice(0, 6),
            ctrls: ctrls.slice(0, 8)
        };
    }""", [sel, vw, vh])
    if info.get('missing'):
        record(fails, warns, 'fail', f'{name} {vw}x{vh}: missing {sel}')
        return
    if (info.get('overflowX') or 0) > 4:
        record(fails, warns, 'fail', f'{name} {vw}x{vh}: horizontal overflow {info.get("overflowX"):.1f}px')
    if vh <= 400:
        ratio = info.get('ratio') or 0
        scroll_h = info.get('scrollH') or 0
        # Spots shares the viewport with the 3D chart, so require a visible
        # list rather than a 55% floor that would shove 出发/台钓 off-screen.
        floor = 0.38 if name == 'spots' else 0.48
        if ratio < floor or scroll_h < 80:
            record(fails, warns, 'fail', f'{name} {vw}x{vh}: scrollable {info.get("scrollSel")} only {100*ratio:.1f}% / {scroll_h:.0f}px')
    for t in info.get('titles') or []:
        record(fails, warns, 'fail', f'{name} {vw}x{vh}: title {t.get("fs"):.1f}px > 21 ({t.get("txt")})')
    for t in info.get('tiny') or []:
        record(fails, warns, 'fail', f'{name} {vw}x{vh}: micro-text {t.get("fs"):.1f}px < 11.5 ({t.get("cls")} {t.get("txt")})')
    for c in info.get('ctrls') or []:
        record(fails, warns, 'fail', f'{name} {vw}x{vh}: control {c.get("w"):.1f}x{c.get("h"):.1f} < 26 ({c.get("txt")})')
    print(f'[OK] {name} {vw}x{vh} overflowX={info.get("overflowX")} scroll={100*(info.get("ratio") or 0):.0f}%', flush=True)


async def test_modal_ergonomics(page, fails, warns):
    for vw, vh in VIEWPORTS:
        await page.set_viewport_size({'width': vw, 'height': vh})
        await settle(page, 80)
        for name, opener, sel in MODAL_OPENERS:
            await close_modals(page)
            await page.evaluate(opener)
            try:
                await audit_modal_layout(page, name, sel, vw, vh, fails, warns)
            except Exception as e:
                record(fails, warns, 'fail', f'{name} {vw}x{vh}: {e}')
            await close_modals(page)


async def capture_showcase(page, shot_path: Path, fails, warns):
    await close_modals(page)
    await page.set_viewport_size({'width': 1440, 'height': 900})
    await page.evaluate("""() => { const F = window.__fida; if (F && F.ui) F.ui.dex(); }""")
    await wait_sel(page, '#dex-search-slimshi')
    await type_search(page, '#dex-search-slimshi', '翘嘴')
    await settle(page, 200)

    ok = await page.evaluate("""async () => {
        const existing = document.getElementById('w31-tackle-showcase-slimshi');
        if (existing) existing.remove();
        const overlay = document.createElement('div');
        overlay.id = 'w31-tackle-showcase-slimshi';
        overlay.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:80;display:flex;gap:12px;align-items:stretch;pointer-events:none;';
        const mkCard = (label) => {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'background:rgba(252,254,255,.94);border-radius:16px;padding:8px 10px 10px;box-shadow:0 12px 28px rgba(16,32,48,.22);';
            const cap = document.createElement('div');
            cap.textContent = label;
            cap.style.cssText = 'font:700 12px/1.3 "Noto Serif SC",serif;color:#1d3a50;margin-bottom:4px;';
            const cvs = document.createElement('canvas');
            cvs.width = 420; cvs.height = 280;
            cvs.style.cssText = 'width:210px;height:140px;display:block;border-radius:12px;background:#0b1c28;';
            wrap.append(cap, cvs);
            return { wrap, cvs };
        };
        const lureCard = mkCard('3D Minnow · 透明舌板 + 分层鱼眼');
        const floatCard = mkCard('Herabuna · 荧光目格漂尾');
        overlay.append(lureCard.wrap, floatCard.wrap);
        document.body.append(overlay);
        const THREE = await import('three');
        const tackle = await import('./js_slimshi/tackle_slimshi.js');
        const { createLure, createFloat } = tackle;
        const draw = (cvs, builder, camPos, lookAt) => {
            const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
            renderer.setSize(420, 280, false);
            renderer.setClearColor(0x0b1c28, 1);
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            const scene = new THREE.Scene();
            scene.add(new THREE.HemisphereLight(0xf3fbff, 0x1a2a38, 1.15));
            const key = new THREE.DirectionalLight(0xfff6ea, 2.2);
            key.position.set(0.7, 1.5, 1.3);
            scene.add(key);
            const fill = new THREE.DirectionalLight(0x9ad4ff, 0.55);
            fill.position.set(-1.2, 0.4, -0.6);
            scene.add(fill);
            const obj = builder();
            const g = obj && obj.group ? obj.group : obj;
            g.rotation.y = 0.62;
            scene.add(g);
            const cam = new THREE.PerspectiveCamera(28, 420 / 280, 0.008, 8);
            cam.position.set(camPos[0], camPos[1], camPos[2]);
            cam.lookAt(lookAt[0], lookAt[1], lookAt[2]);
            renderer.render(scene, cam);
            return true;
        };
        try {
            draw(lureCard.cvs, () => createLure('minnow'), [0.055, 0.012, 0.09], [0, 0, 0]);
            draw(floatCard.cvs, () => createFloat('ry'), [0.10, 0.05, 0.22], [0, 0.03, 0]);
            return { ok: true };
        } catch (e) {
            return { ok: false, why: String(e && e.stack || e) };
        }
    }""")
    if not ok or not ok.get('ok'):
        record(fails, warns, 'fail', f'3D showcase paint failed: {ok}')
    await settle(page, 240)
    shot_path.parent.mkdir(parents=True, exist_ok=True)
    await page.screenshot(path=str(shot_path), full_page=False)
    if not shot_path.exists() or shot_path.stat().st_size < 8000:
        record(fails, warns, 'fail', f'showcase png missing or tiny: {shot_path}')
    print(f'[OK] showcase {shot_path.name} bytes={shot_path.stat().st_size if shot_path.exists() else 0}', flush=True)


async def main_async(url: str) -> int:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    fails, warns = [], []
    shot_path = SHOT_DIR / SHOT_NAME
    probe = with_query(url, **{'dev': '1', 'probe': '1'})
    async with async_playwright() as p:
        browser = await launch_browser(p)
        page = await browser.new_page()
        try:
            await page.set_viewport_size({'width': 1440, 'height': 900})
            await page.goto(probe, wait_until='domcontentloaded', timeout=25000)
            await wait_title_ready(page)
            await go_ready(page, 'reservoir', 'tai')
            await test_dex_search(page, fails, warns)
            await test_armory_search(page, fails, warns)
            await test_modal_ergonomics(page, fails, warns)
            await capture_showcase(page, shot_path, fails, warns)
        finally:
            await browser.close()
    report = {
        'fails': len(fails),
        'warns': len(warns),
        'fail_rows': fails,
        'warn_rows': warns,
        'shot': str(shot_path),
    }
    (REPORT_DIR / 'last_report_slimshi.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'fails': len(fails), 'warns': len(warns)}, ensure_ascii=False), flush=True)
    if fails:
        print(f'DONE fails={len(fails)} warns={len(warns)}', flush=True)
        return 1
    print(f'DONE fails=0 warns={len(warns)}', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8843/')
    args = ap.parse_args()
    os.environ.setdefault(
        'PYTHONPYCACHEPREFIX',
        str(ROOT / 'tmp_work_slimshi' / 'w31_modal_tackle_slimshi' / 'pycache_slimshi')
    )
    raise SystemExit(asyncio.run(main_async(args.url)))


if __name__ == '__main__':
    main()
