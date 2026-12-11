#!/usr/bin/env python3
"""Audit raster assets for perceptual WebP q=86 savings; optionally stage or unpack a GPT zip."""
from __future__ import annotations

import argparse
import io
import json
import shutil
import sys
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / 'tmp_work_slimshi' / 'w26_prelaunch_slimshi'
QUALITY = 86
RASTER = {'.jpg', '.jpeg', '.png', '.webp'}
SKIP_DIR_NAMES = {'__pycache__', '.git'}


def iter_rasters(root: Path):
    if not root.exists():
        return
    for p in root.rglob('*'):
        if not p.is_file():
            continue
        if any(part in SKIP_DIR_NAMES or part.startswith('.') for part in p.parts):
            continue
        if p.suffix.lower() in RASTER:
            yield p


def alpha_clean(im: Image.Image) -> Image.Image:
    if im.mode not in ('RGBA', 'LA'):
        return im.convert('RGB') if im.mode not in ('RGB', 'L') else im
    extrema = im.getextrema()
    alpha = extrema[-1]
    if alpha[0] >= 250:
        return im.convert('RGB')
    bbox = im.split()[-1].getbbox()
    if bbox:
        im = im.crop(bbox)
    return im


def webp_bytes(im: Image.Image, q: int = 86) -> bytes:
    cleaned = alpha_clean(im)
    buf = io.BytesIO()
    save_kw = {'format': 'WEBP', 'quality': q, 'method': 4}
    if cleaned.mode in ('RGBA', 'LA'):
        save_kw['lossless'] = False
    cleaned.save(buf, **save_kw)
    return buf.getvalue()


def audit_file(path: Path, q: int = 86) -> dict:
    raw = path.stat().st_size
    try:
        with Image.open(path) as im:
            im.load()
            data = webp_bytes(im, q)
            mode = im.mode
            size = im.size
    except Exception as e:
        try:
            rel = str(path.relative_to(ROOT))
        except Exception:
            rel = str(path)
        return {'path': rel, 'bytes': raw, 'webp': None, 'error': str(e)}
    return {
        'path': str(path.relative_to(ROOT)) if str(path).startswith(str(ROOT)) else str(path),
        'bytes': raw,
        'webp': len(data),
        'save': max(0, raw - len(data)),
        'mode': mode,
        'wh': list(size),
    }


def write_staged(src: Path, dest: Path, data: bytes):
    dest.parent.mkdir(parents=True, exist_ok=True)
    stem = dest.stem
    if stem.endswith('_slimshi'):
        out = dest.with_suffix('.webp')
    else:
        out = dest.with_name(dest.stem + '_slimshi.webp')
    out.write_bytes(data)
    return out


def unpack_zip(zpath: Path, dest: Path) -> Path:
    dest.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(dest)
    return dest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--stage-dir', default='')
    ap.add_argument('--zip', dest='zip_path', default='')
    ap.add_argument('--quality', type=int, default=86)
    ap.add_argument('--json-out', default='')
    A = ap.parse_args()
    q = int(A.quality)

    roots = []
    if A.zip_path:
        zpath = Path(A.zip_path)
        if not zpath.is_file():
            sys.exit(f'zip not found: {zpath}')
        unpack_root = WORK / 'gpt_unpack_slimshi'
        if unpack_root.exists():
            shutil.rmtree(unpack_root)
        unpack_zip(zpath, unpack_root)
        roots.append(unpack_root)
        print(f'unpacked {zpath} -> {unpack_root}')
    else:
        roots.append(ROOT / 'assets_slimshi')
        models = ROOT / 'models_slimshi'
        if models.exists():
            roots.append(models)
        nested = ROOT / 'assets_slimshi' / 'models_slimshi'
        if nested.exists():
            roots.append(nested)

    rows = []
    for root in roots:
        for p in iter_rasters(root):
            rows.append(audit_file(p, q))

    ok = [r for r in rows if r.get('webp') is not None]
    err = [r for r in rows if r.get('webp') is None]
    src_b = sum(r['bytes'] for r in ok)
    web_b = sum(r['webp'] for r in ok)
    save_b = src_b - web_b
    print(f'audited {len(ok)} rasters (+{len(err)} unreadable)')
    print(f'source {src_b / 1e6:.2f} MB -> webp q={q} {web_b / 1e6:.2f} MB')
    print(f'savings {save_b / 1e6:.2f} MB ({(100 * save_b / src_b) if src_b else 0:.1f}%)')
    for r in sorted(ok, key=lambda x: -x['save'])[:12]:
        print(f"  {r['path']}: {r['bytes']/1e6:.2f} -> {r['webp']/1e6:.2f} MB")

    if A.stage_dir:
        stage = Path(A.stage_dir)
        stage.mkdir(parents=True, exist_ok=True)
        n = 0
        for root in roots:
            for p in iter_rasters(root):
                try:
                    with Image.open(p) as im:
                        im.load()
                        data = webp_bytes(im, q)
                except Exception:
                    continue
                rel = p.name
                write_staged(p, stage / rel, data)
                n += 1
        print(f'staged {n} webp files -> {stage}')

    report = {
        'quality': q,
        'files': len(ok),
        'source_bytes': src_b,
        'webp_bytes': web_b,
        'saved_bytes': save_b,
        'saved_mb': round(save_b / 1e6, 3),
        'errors': err,
    }
    outp = Path(A.json_out) if A.json_out else WORK / 'webp_audit_slimshi.json'
    outp.parent.mkdir(parents=True, exist_ok=True)
    outp.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'report {outp}')
    return 0 if not err else 0


if __name__ == '__main__':
    raise SystemExit(main())
