#!/usr/bin/env python3
"""SW v28 3D fish-mouth morphology inspector + studio contact sheet.

Tests 12 species spanning all 10 oral archetypes, plus mesh integrity across
every LOOKS key. Renders n3_we_fish_mouth_archetypes_sheet_slimshi.png and
recaptures n3_wd2_fly_calm_hud_slimshi.png after live stream/fly frames.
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
REPORT_DIR = WORK / 'w28_mouth3d_slimshi'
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
SHEET_NAME = 'n3_we_fish_mouth_archetypes_sheet_slimshi.png'
FLY_SHOT = 'n3_wd2_fly_calm_hud_slimshi.png'
REP_SPECIES = (
    'culter', 'carp', 'crucian', 'blackcarp', 'bass', 'catfish',
    'pike', 'salmon', 'hairtail', 'seabream', 'bluefin', 'marlin',
)
ARCH_EXPECT = {
    'culter': 'sky_scoop',
    'carp': 'inferior_cushion',
    'crucian': 'cyprinid_dainty',
    'blackcarp': 'cyprinid_crusher',
    'bass': 'bucket_maxilla',
    'catfish': 'wide_crescent',
    'pike': 'duckbill_pike',
    'salmon': 'salmonid_kype',
    'hairtail': 'fang_blade',
    'seabream': 'reef_crusher',
    'bluefin': 'pelagic_torpedo',
    'marlin': 'billfish_spear',
}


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


MEASURE_JS = r"""
async ({ ids }) => {
  const F = window.__fida, T = F.THREE;
  const fishMod = await import('./js_slimshi/fish_slimshi.js');
  const BODY_TAIL = -0.33, SNOUT = 0.5;
  const zOfU = (u) => BODY_TAIL + (SNOUT - BODY_TAIL) * u;
  const z80 = zOfU(0.80), z92 = zOfU(0.92);

  const finite = (n) => Number.isFinite(n);
  const inspect = (lookId, detail) => {
    const L = fishMod.LOOKS[lookId];
    const built = fishMod.buildFish(lookId, { detail });
    const grp = built && built.group ? built.group : built;
    grp.updateMatrixWorld(true);
    const arch = (typeof fishMod.oralArchetypeOf === 'function')
      ? fishMod.oralArchetypeOf(lookId, L)
      : null;
    let nanPos = 0, nanNrm = 0, degBody = 0, bodyTris = 0, corneaOk = true, corneaSeen = false;
    let zUpper = -Infinity, zLower = -Infinity, zHi = -Infinity, zLo = -Infinity;
    let w92 = 0, y92Max = -Infinity, y92Min = Infinity, n92 = 0;
    let jawMinZ = Infinity, jawMaxZ = -Infinity;
    const jawVerts = [];

    grp.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const mat = m.material;
      if (mat && (mat.userData && mat.userData.isCornea)) {
        corneaSeen = true;
        const hex = mat.color && mat.color.getHex ? mat.color.getHex() : -1;
        if (hex !== 0x05090d || !(mat.clearcoat >= 0.99)) corneaOk = false;
      }
      const pos = m.geometry.attributes.position;
      const nrm = m.geometry.attributes.normal;
      const rig = m.geometry.attributes.aRig;
      const piv = m.geometry.attributes.aPiv;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (!finite(x + y + z)) nanPos++;
        if (nrm && !finite(nrm.getX(i) + nrm.getY(i) + nrm.getZ(i))) nanNrm++;
        const rid = rig ? rig.getX(i) : 0;
        const rw = rig ? rig.getY(i) : 0;
        if (z >= z80 && Math.abs(x) <= 0.018) {
          if (rid > 7.5 && rid < 8.5 && rw > 0.2) zUpper = Math.max(zUpper, z);
          else if (rid > 6.5 && rid < 7.5 && rw > 0.2) zLower = Math.max(zLower, z);
          else if (!rig) {
            if (y >= 0) zUpper = Math.max(zUpper, z);
            else zLower = Math.max(zLower, z);
          }
        }
        if (z >= z80) {
          if (y > 0.006) zHi = Math.max(zHi, z);
          if (y < -0.006) zLo = Math.max(zLo, z);
        }
        if (Math.abs(z - z92) < 0.014) {
          w92 = Math.max(w92, Math.abs(x) * 2);
          y92Max = Math.max(y92Max, y);
          y92Min = Math.min(y92Min, y);
          n92++;
        }
        if (rig && (rig.getX(i) > 6.5 && rig.getX(i) < 8.5) && rig.getY(i) > 0.25) {
          jawMinZ = Math.min(jawMinZ, z);
          jawMaxZ = Math.max(jawMaxZ, z);
        }
        if (rig && piv && (rig.getX(i) > 6.5 && rig.getX(i) < 8.5) && rig.getY(i) > 0.15) {
          jawVerts.push({
            id: rig.getX(i), w: rig.getY(i),
            x, y, z, iy: piv.getY(i), iz: piv.getZ(i)
          });
        }
      }
      if (rig && m.geometry.index) {
        const arr = m.geometry.index.array;
        const pa = pos.array;
        for (let t = 0; t < arr.length; t += 3) {
          bodyTris++;
          const ia = arr[t] * 3, ib = arr[t + 1] * 3, ic = arr[t + 2] * 3;
          const abx = pa[ib] - pa[ia], aby = pa[ib + 1] - pa[ia + 1], abz = pa[ib + 2] - pa[ia + 2];
          const acx = pa[ic] - pa[ia], acy = pa[ic + 1] - pa[ia + 1], acz = pa[ic + 2] - pa[ia + 2];
          const cx = aby * acz - abz * acy, cy = abz * acx - abx * acz, cz = abx * acy - aby * acx;
          const area2 = cx * cx + cy * cy + cz * cz;
          if (!(area2 > 1e-18)) degBody++;
        }
      }
    });

    let chinFold = false, chinDrop = 0;
    const open = 0.24;
    for (const v of jawVerts) {
      if (v.id >= 7.5) continue;
      const g = open * v.w;
      const c = Math.cos(g), s = Math.sin(g);
      const qy = v.y - v.iy, qz = v.z - v.iz;
      const ny = v.iy + qy * c - qz * s;
      const nz = v.iz + qy * s + qz * c;
      chinDrop = Math.min(chinDrop, ny - v.y);
      if (nz < v.iz - 0.035 && ny > v.iy + 0.004) chinFold = true;
    }

    const box = new T.Box3().setFromObject(grp);
    const nanBox = !finite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z);
    const h92 = (n92 > 8 && y92Max > y92Min) ? (y92Max - y92Min) : 0;
    const aspect = h92 > 1e-5 ? w92 / h92 : 0;
    const gape = (finite(jawMaxZ) && finite(jawMinZ) && jawMaxZ > jawMinZ) ? (jawMaxZ - jawMinZ) : 0;
    if (grp.parent) grp.parent.remove(grp);
    try { if (built && built.dispose) built.dispose(); } catch (e) {}
    return {
      lookId, arch, seafood: !!(L && L.kind),
      nanPos, nanNrm, degBody, bodyTris, nanBox, corneaOk, corneaSeen,
      zUpper: finite(zUpper) ? +zUpper.toFixed(5) : null,
      zLower: finite(zLower) ? +zLower.toFixed(5) : null,
      underbite: (finite(zLower) && finite(zUpper)) ? +(zLower - zUpper).toFixed(5) : null,
      overhang: (finite(zUpper) && finite(zLower)) ? +(zUpper - zLower).toFixed(5) : null,
      aspect: +aspect.toFixed(4), w92: +w92.toFixed(5), h92: +h92.toFixed(5),
      gape: +gape.toFixed(5),
      zHi: finite(zHi) ? +zHi.toFixed(5) : null,
      zLo: finite(zLo) ? +zLo.toFixed(5) : null,
      chinFold, chinDrop: +chinDrop.toFixed(5),
      minY: +box.min.y.toFixed(4), maxY: +box.max.y.toFixed(4),
      minZ: +box.min.z.toFixed(4), maxZ: +box.max.z.toFixed(4)
    };
  };

  const looks = Object.keys(fishMod.LOOKS);
  const all = [];
  const errors = [];
  for (const id of looks) {
    try {
      all.push(inspect(id, fishMod.LOOKS[id] && fishMod.LOOKS[id].kind ? 0.45 : 1));
    } catch (e) {
      errors.push({ id, err: String(e && e.message || e).slice(0, 220) });
    }
  }
  const reps = {};
  for (const id of ids) {
    const hit = all.find((x) => x.lookId === id);
    if (hit) reps[id] = hit;
  }
  return { looks: looks.length, all, reps, errors, archFn: typeof fishMod.oralArchetypeOf === 'function' };
}
"""

SHEET_JS = r"""
async ({ species, sheetW, sheetH }) => {
  const F = window.__fida, T = F.THREE;
  const fishMod = await import('./js_slimshi/fish_slimshi.js');
  const content = await import('./js_slimshi/content_slimshi.js');

  const sheet = document.createElement('canvas');
  sheet.width = sheetW; sheet.height = sheetH;
  const sg = sheet.getContext('2d');
  sg.fillStyle = '#12151a';
  sg.fillRect(0, 0, sheetW, sheetH);
  sg.fillStyle = '#e8e4d8';
  sg.font = '600 28px "Noto Serif SC", "PingFang SC", "Songti SC", serif';
  sg.fillText('Fida 口腔形态学 · 10 Oral Archetypes', 36, 44);
  sg.font = '16px "Noto Serif SC", "PingFang SC", serif';
  sg.fillStyle = '#9aa3ad';
  sg.fillText('Side profile  ·  3/4 jaw close-up (rest / slight gape)  ·  dark-slate studio', 36, 70);

  const cols = 4, rows = 3;
  const gridY0 = 92, gridH = sheetH - gridY0 - 18;
  const cellW = sheetW / cols, cellH = gridH / rows;
  const viewW = Math.floor((cellW - 28) / 2);
  const viewH = Math.floor(cellH - 58);

  const rtCanvas = document.createElement('canvas');
  rtCanvas.width = viewW; rtCanvas.height = viewH;
  const renderer = new T.WebGLRenderer({ canvas: rtCanvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setSize(viewW, viewH, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new T.Scene();
  scene.background = new T.Color(0x1a1e24);
  scene.add(new T.HemisphereLight(0xc9d6e4, 0x2a241c, 0.72));
  const key = new T.DirectionalLight(0xfff4e6, 1.35);
  key.position.set(0.55, 0.42, 0.35);
  scene.add(key);
  const fill = new T.DirectionalLight(0xa8c4e0, 0.42);
  fill.position.set(-0.55, 0.12, 0.2);
  scene.add(fill);
  const rim = new T.DirectionalLight(0x88a0c0, 0.55);
  rim.position.set(-0.1, 0.25, -0.7);
  scene.add(rim);

  const cam = new T.PerspectiveCamera(32, viewW / viewH, 0.01, 8);

  const frameHead = (grp, mode) => {
    grp.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(grp);
    const snout = box.max.z;
    const bill = Math.max(0, snout - 0.52);
    const aim = new T.Vector3(0, 0.008, snout - 0.07 - bill * 0.25);
    if (mode === 'side') {
      cam.position.set(0.34 + bill * 0.85, 0.02, snout - 0.06);
    } else {
      cam.position.set(0.16 + bill * 0.35, 0.05, snout + 0.20 + bill * 0.4);
    }
    cam.lookAt(aim);
    cam.updateProjectionMatrix();
  };

  const labels = {
    sky_scoop: 'sky_scoop 上翘兜颌',
    inferior_cushion: 'inferior_cushion 下位吻唇',
    cyprinid_dainty: 'cyprinid_dainty 细吻端',
    cyprinid_crusher: 'cyprinid_crusher 钝阔颌',
    bucket_maxilla: 'bucket_maxilla 宽板上颌',
    wide_crescent: 'wide_crescent 月牙横裂',
    duckbill_pike: 'duckbill_pike 鸭嘴扁吻',
    salmonid_kype: 'salmonid_kype 鲑鳟微钩',
    fang_blade: 'fang_blade 刃颌獠牙',
    reef_crusher: 'reef_crusher 低位碾口',
    pelagic_torpedo: 'pelagic_torpedo 鱼雷鼻锥',
    billfish_spear: 'billfish_spear 剑吻',
  };

  for (let i = 0; i < species.length; i++) {
    const id = species[i];
    const col = i % cols, row = (i / cols) | 0;
    const x0 = col * cellW, y0 = gridY0 + row * cellH;
    const L = fishMod.LOOKS[id];
    const arch = fishMod.oralArchetypeOf(id, L);
    const zh = (content.SPECIES[id] && content.SPECIES[id].zh) || id;
    const built = fishMod.buildFish(id, { detail: 1 });
    const grp = built.group;
    scene.add(grp);

    built.animate(0, { gulp: 0, speed: 0, struggle: 0, wetness: 1.05, dead: true });
    frameHead(grp, 'side');
    renderer.setClearColor(0x1a1e24, 1);
    renderer.render(scene, cam);
    sg.drawImage(rtCanvas, x0 + 10, y0 + 44, viewW, viewH);

    built.animate(0, { gulp: 0.42, speed: 0, struggle: 0, wetness: 1.05, dead: false });
    frameHead(grp, 'q');
    renderer.render(scene, cam);
    sg.drawImage(rtCanvas, x0 + 14 + viewW, y0 + 44, viewW, viewH);

    sg.fillStyle = '#d8d2c4';
    sg.font = '600 18px "Noto Serif SC", "PingFang SC", serif';
    sg.fillText(zh + '  ' + id, x0 + 12, y0 + 22);
    sg.fillStyle = '#8fa0b0';
    sg.font = '13px "Noto Serif SC", "PingFang SC", serif';
    sg.fillText(labels[arch] || arch, x0 + 12, y0 + 40);

    scene.remove(grp);
    try { if (built.dispose) built.dispose(); } catch (e) {}
  }

  renderer.dispose();
  const host = document.getElementById('mouth-sheet-host') || document.createElement('canvas');
  host.id = 'mouth-sheet-host';
  host.width = sheetW; host.height = sheetH;
  host.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#111;';
  host.getContext('2d').drawImage(sheet, 0, 0);
  document.body.appendChild(host);
  return { ok: true, w: sheetW, h: sheetH };
}
"""


async def recapture_fly(page, dest: Path):
    await page.set_viewport_size({'width': 1440, 'height': 900})
    await page.evaluate("""() => {
        const F = window.__fida;
        document.querySelectorAll('.modal').forEach((el) => el.remove());
        const host = document.getElementById('mouth-sheet-host');
        if (host) host.remove();
        if (F && F.ui) {
          F.ui.modalOpen = false;
          try { for (const m of ['tai', 'lure', 'sea', 'fly', 'ice', 'raid']) F.profile.tutorial[m] = true; } catch (e) {}
        }
        if (F && F.game) {
          F.game.paused = false;
          F.game.uiBlock = false;
          F.game.warmingCurtain = false;
        }
        try { F.ui.go('stream', 'fly'); } catch (e) {}
        try { F.game.setTime('morning', 'clear'); F.game.setHour(10.5); } catch (e) {}
        try { if (F.engine && F.engine.resize) F.engine.resize(); } catch (e) {}
    }""")
    t0 = time.perf_counter()
    last = None
    while (time.perf_counter() - t0) < 20:
        last = await page.evaluate("""() => {
            const F = window.__fida, g = F && F.game;
            const c = document.getElementById('curtain');
            const playOk = !!(g && g.state === 'play' && g.modeId === 'fly'
                && g.spotDef && g.spotDef.id === 'stream');
            if (playOk) {
              g.warmingCurtain = false; g.paused = false; g.uiBlock = false;
              if (c) { c.classList.remove('on'); c.style.display = 'none'; c.style.pointerEvents = 'none'; }
              try { g.setTime('morning', 'clear'); g.setHour(10.5); } catch (e) {}
            }
            const curtainOn = !!(c && c.classList.contains('on') && c.style.display !== 'none');
            return { playOk, curtainOn, state: g && g.state, mode: g && g.modeId, frames: g && g.frame, hour: g && g.hour };
        }""")
        if last and last.get('playOk') and not last.get('curtainOn'):
            break
        await asyncio.sleep(0.05)
    else:
        raise AssertionError(f'fly/stream not live: {last}')
    settle = await page.evaluate("""async () => {
        const F = window.__fida, g = F && F.game, m = g && g.mode;
        const skip = document.querySelector('.curtain-skip');
        if (skip && !skip.disabled) { try { skip.click(); } catch (e) {} }
        if (g) {
          g.paused = false; g.uiBlock = false; g.warmingCurtain = false; g.liveBakeActive = false; g.pipOn = true;
          try { g.setTime('morning', 'clear'); g.setHour(10.5); } catch (e) {}
        }
        try { if (m && m.flyPos && Number.isFinite(m.flyPos.x)) m.state = 'drift'; else if (m) m.state = 'ready'; } catch (e) {}
        const t0 = performance.now();
        while (performance.now() - t0 < 8000) {
          const warm = g && g.warmup && g.warmup.status;
          const ready = !!(warm && warm.ready);
          const elapsed = performance.now() - t0;
          if (ready && elapsed >= 2500) break;
          await new Promise((r) => requestAnimationFrame(r));
        }
        for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r));
        const rinfo = F && F.engine && F.engine.renderer && F.engine.renderer.info && F.engine.renderer.info.render;
        return { ms: performance.now() - t0, calls: rinfo && rinfo.calls, tris: rinfo && rinfo.triangles, rig: m && m.state };
    }""")
    await page.screenshot(path=str(dest), full_page=False)
    last = dict(last or {})
    last['settle'] = settle
    return last


async def run(url):
    fails = []
    report = {'reps': {}, 'integrity': [], 'fails': []}
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    async with async_playwright() as p:
        browser = await launch_browser(p)
        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        await ctx.add_init_script("window.__FIDA_FAST_TEST__ = true;")
        page = await ctx.new_page()
        page.set_default_timeout(60000)
        try:
            boot_url = with_query(url, **{'dev': '1', 'probe': '1', 'q': 'medium'})
            await page.goto(boot_url, wait_until='commit')
            boot_ms = await wait_title_ready(page)
            print(f'[BOOT] title ready in {boot_ms:.0f}ms', flush=True)

            meas = await page.evaluate(MEASURE_JS, {'ids': list(REP_SPECIES)})
            report['looks'] = meas.get('looks')
            report['errors'] = meas.get('errors') or []
            report['archFn'] = meas.get('archFn')
            if not meas.get('archFn'):
                fails.append('oralArchetypeOf is not exported')
            for err in report['errors']:
                fails.append(f"build {err.get('id')}: {err.get('err')}")

            seafood_ok = 0
            fish_ok = 0
            for rec in meas.get('all') or []:
                issues = []
                if rec.get('nanPos') or rec.get('nanNrm') or rec.get('nanBox'):
                    issues.append(f"NaN pos={rec.get('nanPos')} nrm={rec.get('nanNrm')} box={rec.get('nanBox')}")
                if rec.get('degBody'):
                    issues.append(f"degenerate body tris={rec.get('degBody')}/{rec.get('bodyTris')}")
                if rec.get('seafood'):
                    if issues:
                        fails.append(f"seafood {rec['lookId']}: {issues}")
                    else:
                        seafood_ok += 1
                    continue
                if rec.get('corneaSeen') and not rec.get('corneaOk'):
                    issues.append('cornea invariant broken')
                if rec.get('chinFold'):
                    issues.append(f"chin self-intersection on open gape drop={rec.get('chinDrop')}")
                if issues:
                    fails.append(f"look {rec['lookId']}: {issues}")
                else:
                    fish_ok += 1
            report['integrity_ok'] = {'fish': fish_ok, 'seafood': seafood_ok}
            print(f'[MESH] fish_ok={fish_ok} seafood_ok={seafood_ok} looks={meas.get("looks")}', flush=True)

            reps = meas.get('reps') or {}
            report['reps'] = reps
            for sid, want in ARCH_EXPECT.items():
                rec = reps.get(sid) or {}
                got = rec.get('arch')
                print(
                    f"  [{sid}] arch={got} under={rec.get('underbite')} over={rec.get('overhang')} "
                    f"aspect={rec.get('aspect')} gape={rec.get('gape')} zU={rec.get('zUpper')} zL={rec.get('zLower')}",
                    flush=True,
                )
                if got != want:
                    fails.append(f'{sid} arch={got} want={want}')

            def num(sid, key):
                rec = reps.get(sid) or {}
                v = rec.get(key)
                return v if isinstance(v, (int, float)) else None

            for sid in ('culter', 'hairtail'):
                u = num(sid, 'underbite')
                if u is None or u < 0.008:
                    fails.append(f'{sid} underbite {u} < 0.008')
            over = num('carp', 'overhang')
            if over is None or over < 0.008:
                fails.append(f'carp snout overhang {over} < 0.008')

            asp_pike = num('pike', 'aspect')
            asp_cat = num('catfish', 'aspect')
            asp_ref = min(x for x in (num('seabream', 'aspect'), num('crucian', 'aspect')) if x and x > 0)
            if not asp_pike or asp_pike < 1.35 * asp_ref:
                fails.append(f'pike aspect {asp_pike} < 1.35x ref {asp_ref}')
            if not asp_cat or asp_cat < 1.35 * asp_ref:
                fails.append(f'catfish aspect {asp_cat} < 1.35x ref {asp_ref}')

            g_bass = num('bass', 'gape')
            g_cruc = num('crucian', 'gape')
            if not g_bass or not g_cruc or g_bass < g_cruc * 1.35:
                fails.append(f'bass gape {g_bass} not distinctly deeper than crucian {g_cruc}')

            rec_m = reps.get('marlin') or {}
            z_hi = rec_m.get('zHi')
            z_lo = rec_m.get('zLo')
            z_max = rec_m.get('maxZ')
            bill = None
            if isinstance(z_hi, (int, float)) and isinstance(z_lo, (int, float)):
                bill = z_hi - z_lo
            if bill is None and isinstance(z_max, (int, float)) and isinstance(z_lo, (int, float)):
                bill = z_max - z_lo
            if bill is None or bill < 0.15:
                fails.append(f'marlin upper bill ahead of lower tip {bill} < 0.15 (zHi={z_hi} zLo={z_lo} maxZ={z_max})')

            await page.set_viewport_size({'width': 2400, 'height': 1800})
            sheet = await page.evaluate(SHEET_JS, {
                'species': list(REP_SPECIES), 'sheetW': 2400, 'sheetH': 1800,
            })
            print(f'[SHEET] rendered {sheet}', flush=True)
            host = page.locator('#mouth-sheet-host')
            await host.screenshot(path=str(SHOT_DIR / SHEET_NAME))
            print(f'[SHEET] wrote {SHOT_DIR / SHEET_NAME}', flush=True)

            fly_dest = SHOT_DIR / FLY_SHOT
            fly_info = await recapture_fly(page, fly_dest)
            print(f'[FLY] recaptured {fly_dest.name} {fly_info}', flush=True)
        finally:
            await page.close()
            await ctx.close()
            await browser.close()

    report['fails'] = fails
    report['ok'] = not fails
    (REPORT_DIR / 'mouth_morphology_report_slimshi.json').write_text(
        json.dumps(report, indent=2), encoding='utf-8'
    )
    if fails:
        print(f'\nFAIL {len(fails)}', flush=True)
        for f in fails:
            print(f'  - {f}', flush=True)
        return 1
    print(f'\nPASS looks={report.get("looks")} reps=12 fails=0', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8840/')
    args = ap.parse_args()
    os.environ.setdefault('PYTHONDONTWRITEBYTECODE', '1')
    rc = asyncio.run(run(args.url))
    sys.exit(rc)


if __name__ == '__main__':
    main()
