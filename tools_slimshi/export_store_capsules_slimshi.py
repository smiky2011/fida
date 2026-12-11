#!/usr/bin/env python3
"""Render the 9 official store capsules from GPT Pack G01 keyart or the best in-repo scenic still."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / 'tmp_work_slimshi'
SHEET = WORK / 'n3_wd_store_capsules_sheet_slimshi.png'
OUT_DEFAULT = WORK / 'w26_prelaunch_slimshi' / 'capsules_slimshi'

CAPS = (
    ('steam_header_920x430', 920, 430),
    ('steam_small_462x174', 462, 174),
    ('steam_main_1232x706', 1232, 706),
    ('steam_vertical_748x896', 748, 896),
    ('steam_library_600x900', 600, 900),
    ('steam_library_hero_3840x1240', 3840, 1240),
    ('crazygames_landscape_1920x1080', 1920, 1080),
    ('itch_cover_630x500', 630, 500),
    ('minigame_icon_512x512', 512, 512),
)

FONT_CANDIDATES = (
    '/System/Library/Fonts/Supplemental/Songti.ttc',
    '/System/Library/Fonts/STHeiti Light.ttc',
    '/System/Library/Fonts/Hiragino Sans GB.ttc',
    '/Library/Fonts/Songti.ttc',
    '/System/Library/Fonts/Supplemental/Times New Roman.ttf',
)


def pick_source(explicit: Path | None) -> Path:
    if explicit and explicit.is_file():
        return explicit
    custom = ROOT / 'assets_slimshi' / 'custom_slimshi'
    keys = sorted(custom.glob('store_keyart_*_slimshi.jpg')) + sorted(custom.glob('store_keyart_*_slimshi.png'))
    if keys:
        return keys[0]
    ranked = []
    for name in ('title_hero_slimshi.jpg', 'title_ink_scroll_parchment_slimshi.jpg', 'map_3d_relief_albedo_slimshi.jpg'):
        p = custom / name
        if p.is_file():
            ranked.append(p)
    hero = ROOT / 'release_slimshi' / 'steam_slimshi' / 'store_assets_slimshi' / 'screens_slimshi' / 'title_1920_slimshi.png'
    if hero.is_file():
        ranked.append(hero)
    if ranked:
        return ranked[0]
    jpgs = [p for p in custom.glob('*.jpg') if 'normal_map' not in p.name and 'uv_' not in p.name]
    if not jpgs:
        sys.exit('no scenic source image found')
    return max(jpgs, key=lambda p: p.stat().st_size)


def load_font(size: int, index: int = 0):
    for path in FONT_CANDIDATES:
        fp = Path(path)
        if not fp.is_file():
            continue
        try:
            return ImageFont.truetype(str(fp), size=size, index=index)
        except Exception:
            try:
                return ImageFont.truetype(str(fp), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def cover_crop(im: Image.Image, w: int, h: int) -> Image.Image:
    src = im.convert('RGB')
    sw, sh = src.size
    scale = max(w / sw, h / sh)
    nw, nh = max(1, int(sw * scale + 0.5)), max(1, int(sh * scale + 0.5))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    left = max(0, (nw - w) // 2)
    top = max(0, (nh - h) // 2)
    return resized.crop((left, top, left + w, top + h))


def paint_capsule(src: Image.Image, w: int, h: int, gold: bool) -> Image.Image:
    base = cover_crop(src, w, h)
    base = ImageEnhance.Color(base).enhance(1.08)
    base = ImageEnhance.Contrast(base).enhance(1.04)
    draw = ImageDraw.Draw(base, 'RGBA')
    border = max(6, min(w, h) // 48)
    gold_col = (212, 175, 87, 230)
    ink = (24, 18, 10, 210)
    for i in range(border):
        a = 210 if i < 2 or i >= border - 2 else 70
        draw.rectangle((i, i, w - 1 - i, h - 1 - i), outline=(212, 175, 87, a))
    if gold:
        band_h = max(36, h // 7)
        overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        od.rectangle((0, h - band_h - border, w, h), fill=(18, 14, 8, 150))
        title_size = max(18, min(w, h) // 14)
        sub_size = max(12, title_size // 2)
        font = load_font(title_size)
        sub = load_font(sub_size)
        title = 'Fida 钓场'
        sub_t = 'Fida Waters · 12+'
        tw = draw.textbbox((0, 0), title, font=font)
        od.text(((w - (tw[2] - tw[0])) // 2, h - band_h + 4), title, font=font, fill=(255, 244, 214, 255))
        sw = draw.textbbox((0, 0), sub_t, font=sub)
        od.text(((w - (sw[2] - sw[0])) // 2, h - border - sub_size - 8), sub_t, font=sub, fill=gold_col)
        base = Image.alpha_composite(base.convert('RGBA'), overlay).convert('RGB')
        draw = ImageDraw.Draw(base)
        draw.rectangle((border // 2, border // 2, w - 1 - border // 2, h - 1 - border // 2), outline=(176, 138, 60))
    return base.convert('RGB')


def contact_sheet(images: list[tuple[str, Image.Image]]) -> Image.Image:
    thumb_w = 420
    pad = 18
    rows = []
    row = []
    row_w = 0
    max_row = 1320
    for name, im in images:
        scale = thumb_w / im.size[0]
        th = max(80, int(im.size[1] * scale))
        thumb = im.resize((thumb_w, th), Image.Resampling.LANCZOS)
        cap_h = 28
        cell = Image.new('RGB', (thumb_w, th + cap_h), (247, 241, 228))
        cell.paste(thumb, (0, 0))
        d = ImageDraw.Draw(cell)
        d.text((8, th + 6), name, fill=(42, 36, 24), font=load_font(14))
        if row_w + thumb_w + pad > max_row and row:
            rows.append(row)
            row, row_w = [], 0
        row.append(cell)
        row_w += thumb_w + pad
    if row:
        rows.append(row)
    width = max(sum(c.size[0] for c in r) + pad * (len(r) + 1) for r in rows)
    height = pad + sum(max(c.size[1] for c in r) + pad for r in rows)
    sheet = Image.new('RGB', (width, height), (247, 241, 228))
    y = pad
    for r in rows:
        x = pad
        rh = max(c.size[1] for c in r)
        for c in r:
            sheet.paste(c, (x, y))
            x += c.size[0] + pad
        y += rh + pad
    return sheet.filter(ImageFilter.SMOOTH_MORE) if False else sheet


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default='')
    ap.add_argument('--out', default=str(OUT_DEFAULT))
    ap.add_argument('--sheet', default=str(SHEET))
    ap.add_argument('--plain', action='store_true', help='skip gold title band')
    A = ap.parse_args()
    src_path = pick_source(Path(A.src) if A.src else None)
    src = Image.open(src_path)
    out_dir = Path(A.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    rendered = []
    for name, w, h in CAPS:
        im = paint_capsule(src, w, h, gold=not A.plain)
        dest = out_dir / f'{name}_slimshi.png'
        im.save(dest, 'PNG', optimize=True)
        rendered.append((name, im))
        print(f'{name}: {w}x{h} -> {dest}')
    sheet = contact_sheet(rendered)
    sheet_path = Path(A.sheet)
    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, 'PNG', optimize=True)
    print(f'source: {src_path}')
    print(f'sheet: {sheet_path} ({sheet.size[0]}x{sheet.size[1]})')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
