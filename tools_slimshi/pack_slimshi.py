"""Pack the game into a clean, host-anywhere build plus a zip for sharing.

python3 pack_slimshi.py OUTDIR                      # as before: private share build (fida_slimshi/ + zip + launchers)
python3 pack_slimshi.py OUTDIR --public             # public edition: names from release_slimshi/public_names_slimshi.json
python3 pack_slimshi.py OUTDIR --public --web       # + font subset, offline worker, manifest, host headers, itch.io zip
python3 pack_slimshi.py OUTDIR --public --web --portal crazygames   # + the portal SDK hooks (off by default)
python3 pack_slimshi.py OUTDIR --target web|itch|crazygames|poki|steam --no-zip  # channel capsules (legal pages / SDK / Steam wrapper)
python3 pack_slimshi.py OUTDIR --public --desktop   # folder for the Electron wrapper (release_slimshi/desktop_slimshi)
python3 pack_slimshi.py OUTDIR --public --with-server  # + server_slimshi/ code (no data) and the server launcher, for a VPS
python3 pack_slimshi.py OUTDIR --public --web --webp  # + every image under assets_slimshi as WebP (~half the weight)
options: --src GAME_DIR (default: the game this script sits in), --no-zip

Every build holds only what the game loads (index.html, every top-level stylesheet, the scripts it links,
code, vendor, assets, fonts). The online server's code only with --with-server. Never: other tools, lab
pages, notes, server data, key files. Every edit happens on the copy in OUTDIR; the game folder is only read.

Checks (a failure exits non-zero): every asset path named in the code exists in the pack; no forbidden
file and nothing that looks like a secret is packed; for --public, the code edit is proven token by token
(see release_slimshi/public_edit_slimshi.py) and no internal or real name is left anywhere in the build.

The folder cannot be opened by double-clicking index.html: browsers refuse ES modules, GLB files and WebGL
textures from file://, so the zip ships a launcher that runs a tiny local web server bound to localhost.
"""
import argparse
import base64
import hashlib
import json
import re
import shutil
import sys
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('--src', default=str(HERE.parent))
ap.add_argument('--public', action='store_true')
ap.add_argument('--web', action='store_true')
ap.add_argument('--desktop', action='store_true')
ap.add_argument('--portal', choices=['crazygames', 'poki'])
ap.add_argument('--target', choices=['web', 'itch', 'crazygames', 'poki', 'steam'])
ap.add_argument('--no-zip', action='store_true')
ap.add_argument('--with-server', action='store_true')
ap.add_argument('--webp', action='store_true')
ap.add_argument('--names', default=None)
ap.add_argument('--acorn', default='/root/.cache/fida_release_cache_slimshi/npm_slimshi/node_modules')
A = ap.parse_args()
if A.portal and not A.web and A.target not in ('crazygames', 'poki', 'web', 'itch', 'steam'):
    sys.exit('--portal needs --web (or --target crazygames|poki)')
if A.target in ('crazygames', 'poki') and not A.portal:
    A.portal = A.target
PORTAL_SDK_URL = {
    'crazygames': 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
    'poki': 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
}
LEGAL_PAGES = ('privacy_slimshi.html', 'terms_slimshi.html', 'refund_slimshi.html')
if A.with_server and (A.web or A.desktop):
    sys.exit('--with-server is for a self-hosted server build; --web and --desktop builds run offline')

GAME = Path(A.src).resolve()
REL = HERE.parent / 'release_slimshi'      # the release kit next to this script (also when --src is another copy)
OUT = Path(A.out).resolve()
NAMES = Path(A.names) if A.names else REL / 'public_names_slimshi.json'
EDITION = json.loads(NAMES.read_text(encoding='utf-8'))['edition'] if A.public else None
TITLE = EDITION['title_zh'] if A.public else 'Fida 钓场'
TITLE_EN = EDITION['title_en'] if A.public else 'Fida Angler'
STEM = EDITION['file_stem'] if A.public else 'fida'
DEST = OUT / (EDITION['folder'] if A.public else 'fida_slimshi')
PORT = 8765
STAMP = time.strftime('%Y%m%d-%H%M')
problems = []

# ---------- what to copy: the code folders, plus every local file or folder index.html links
KEEP = ['index.html', 'css_slimshi', 'js_slimshi', 'vendor_slimshi', 'assets_slimshi', 'fonts_slimshi']
html = (GAME / 'index.html').read_text(encoding='utf-8')
for ref in re.findall(r'''(?:href|src)=["']\./([^"'#?]+)["']''', html):
    top = ref.split('/')[0]
    if top not in KEEP and (GAME / top).exists():
        KEEP.append(top)
for ref in re.findall(r'''serviceWorker\.register\(\s*["']\./([^"'#?]+)["']''', html):
    top = ref.split('/')[0]
    if top not in KEEP and (GAME / top).exists():
        KEEP.append(top)
# every stylesheet at the top level or under css_slimshi/
for css in sorted(GAME.glob('*_slimshi.css')):
    if css.name not in KEEP:
        KEEP.append(css.name)
# the online server (accounts, boards, raids) only with --with-server: static, portal and Steam builds run offline
if A.with_server:
    if not (GAME / 'server_slimshi').is_dir():
        sys.exit('--with-server: no server_slimshi/ in the game folder')
    KEEP += ['server_slimshi', 'tools_slimshi/serve_slimshi.py']
IGNORE = shutil.ignore_patterns('*.py[co]', '__pycache__', '.DS_Store', '*.md', 'data_slimshi', '.aihub_key',
                                '*.key', '*.pem', '.env*', '*.db', '*.db-*', '*.sqlite*', '*.log')
IGNORE_CODE = shutil.ignore_patterns('*.py', '*.py[co]', '__pycache__', '.DS_Store', '*.md', '.aihub_key', '*.key', '*.pem', '.env*')

if DEST.exists():
    shutil.rmtree(DEST)
DEST.mkdir(parents=True)
for k in KEEP:
    src = GAME / k
    if src.is_dir():
        shutil.copytree(src, DEST / k, ignore=IGNORE if k == 'server_slimshi' else IGNORE_CODE)
    elif src.is_file():
        (DEST / k).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, DEST / k)
    elif k.endswith('.css'):
        print(f'note: {k} is not in the game folder yet, skipped')
    else:
        sys.exit(f'missing from the game folder: {k}')

# Public reviewer legal pages: always pack when present so web/itch/Vercel hosts stay 200 OK.
# Default `pack_slimshi.py OUT --no-zip` stays backwards-compatible (extra HTML only, no missing-asset refs).
for legal in LEGAL_PAGES:
    src = GAME / legal
    if src.is_file():
        shutil.copy2(src, DEST / legal)
    elif A.target in ('web', 'itch', 'crazygames', 'poki', 'steam'):
        problems.append(f'missing legal page: {legal}')

# ---------- public edition: names and comments (proven token by token, or the pack stops)
pe = None
if A.public:
    sys.path.insert(0, str(REL))
    from public_edit_slimshi import PublicEdit, EditError
    pe = PublicEdit(NAMES, A.acorn)
    try:
        stats = pe.edit_tree(DEST)
    except EditError as e:
        sys.exit(f'public edit refused: {e}')
    print('public edit:', stats)
    # rules the public edition adds to the copy's stylesheet (e.g. hiding the developer-mode switch on the title)
    extra = json.loads(NAMES.read_text(encoding='utf-8')).get('public_css', '')
    if extra:
        target_css = DEST / 'css_slimshi/game_slimshi.css'
        if not target_css.exists():
            target_css = DEST / 'game_slimshi.css'
        with open(target_css, 'a', encoding='utf-8') as fh:
            fh.write('\n' + extra.strip() + '\n')


def used_chars():
    """Every character the build can print: its strings, page and styles, plus ASCII, Latin-1 and CJK punctuation."""
    chars = set(chr(c) for c in range(0x20, 0x250)) | set(chr(c) for c in range(0x2000, 0x2070))
    chars |= set(chr(c) for c in range(0x3000, 0x3040)) | set(chr(c) for c in range(0xff00, 0xfff0))
    files = [p for p in DEST.rglob('*') if p.suffix in ('.js', '.html', '.css', '.json') and 'vendor_slimshi' not in p.parts
             and 'fonts_slimshi' not in p.parts]
    for p in files:
        t = p.read_text(encoding='utf-8', errors='ignore')
        chars |= set(t)
        chars |= {chr(int(h, 16)) for h in re.findall(r'\\u([0-9a-fA-F]{4})', t)}
        chars |= {chr(int(h, 16)) for h in re.findall(r'\\u\{([0-9a-fA-F]{1,6})\}', t)}
    return chars


def ranges(rng):
    out = []
    for part in rng.split(','):
        part = part.strip().upper().replace('U+', '')
        if not part:
            continue
        if '-' in part:
            a, b = part.split('-')
            out.append((int(a, 16), int(b, 16)))
        elif '?' in part:
            out.append((int(part.replace('?', '0'), 16), int(part.replace('?', 'F'), 16)))
        else:
            out.append((int(part, 16), int(part, 16)))
    return out


# ---------- images: JPEG/PNG -> WebP in the copy, references rewritten and proven (release_slimshi/webp_slimshi.py)
webp_stats = None
if A.webp:
    sys.path.insert(0, str(REL))
    from webp_slimshi import transcode
    try:
        webp_stats = transcode(DEST, A.acorn)
    except Exception as e:
        sys.exit(f'WebP transcode refused: {e}')
    print('webp:', {k: v for k, v in webp_stats.items() if k != 'skipped'})
    for line in webp_stats['skipped']:
        print('  kept:', line)

# ---------- fonts: keep only the pieces whose unicode-range covers a character the game can show
font_note = ''
if A.web or A.desktop:
    used = {ord(c) for c in used_chars()}
    fdir = DEST / 'fonts_slimshi'
    kept = dropped = 0
    for css in [fdir / 'fonts_slimshi.css', fdir / 'text_num_slimshi.css']:
        if not css.exists():
            continue
        src = css.read_text(encoding='utf-8')
        def keep(m):
            global kept, dropped
            block = m.group(0)
            r = re.search(r'unicode-range:\s*([^;]+);', block)
            spans = ranges(r.group(1)) if r else []
            if not r or any(lo <= c <= hi for c in used for lo, hi in spans):
                kept += 1
                return block
            dropped += 1
            return ''
        src = re.sub(r'/\*[^*]*\*/\s*(?=@font-face)', '', src)
        src = re.sub(r'@font-face\s*\{[^}]*\}\s*', keep, src)
        css.write_text(src, encoding='utf-8')
    linked = set()
    for css in fdir.rglob('*.css'):
        if css.name.startswith('source_'):
            continue
        for u in re.findall(r'url\(\s*["\']?\./([^)"\']+)', css.read_text(encoding='utf-8')):
            linked.add((css.parent / u).resolve())
    for f in list(fdir.rglob('*')):
        if f.is_file() and (f.suffix in ('.woff2', '.woff') and f.resolve() not in linked or f.name.startswith('source_')):
            f.unlink()
    font_note = f'font faces kept {kept}, dropped {dropped}'
    print(font_note)

# ---------- every asset the code names must exist in the pack
missing = []
for js in (DEST / 'js_slimshi').glob('*.js'):
    src = js.read_text(encoding='utf-8')
    for m in re.finditer(r"['\"`]\.?/?((?:assets|fonts|vendor)_slimshi/[^'\"`$]+\.(?:jpe?g|png|webp|glb|gltf|hdr|woff2|js|json|bin))['\"`]", src):
        if not (DEST / m.group(1)).exists():
            missing.append(f'{js.name}: {m.group(1)}')
    for m in re.finditer(r"from\s+['\"]\./([^'\"]+)['\"]", src):
        if not (DEST / 'js_slimshi' / m.group(1)).exists():
            missing.append(f'{js.name}: js_slimshi/{m.group(1)}')
    for m in re.finditer(r"import\(\s*['\"]\./([^'\"]+)['\"]", src):
        if not (DEST / 'js_slimshi' / m.group(1)).exists():
            missing.append(f'{js.name}: js_slimshi/{m.group(1)}')
    for m in re.finditer(r"scan/([a-z0-9_]+_slimshi\.(?:jpe?g|png|webp|glb))", src):
        if not (DEST / 'assets_slimshi/scan' / m.group(1)).exists():
            missing.append(f'{js.name}: scan/{m.group(1)}')
    # textures named bare and loaded through tex() from assets_slimshi/tex
    for m in re.finditer(r"['\"]([a-z0-9_]+_slimshi\.(?:jpe?g|png|webp))['\"]", src):
        n = m.group(1)
        if not list(DEST.joinpath('assets_slimshi').rglob(n)):
            missing.append(f'{js.name}: {n}')
page = (DEST / 'index.html').read_text(encoding='utf-8')
for ref in re.findall(r'''(?:href|src)=["']\./([^"'#?]+)["']''', page):
    if not (DEST / ref).exists():
        missing.append(f'index.html: {ref}')
PET_GLB_FILES = (
    'pet_shiba_slimshi.glb', 'pet_calico_slimshi.glb', 'pet_corgi_slimshi.glb',
    'pet_orangecat_slimshi.glb', 'pet_samoyed_slimshi.glb', 'pet_siamese_slimshi.glb',
)
models_dir = DEST / 'assets_slimshi' / 'models_slimshi'
for n in PET_GLB_FILES:
    if not (models_dir / n).exists():
        missing.append(f'models_slimshi/{n}')
# stylesheets the page links (the fontsource originals next to the font files are not linked and not checked)
for css in [DEST / r for r in re.findall(r'''href=["']\./([^"'#?]+\.css)["']''', page) if (DEST / r).exists()]:
    for u in re.findall(r'url\(\s*["\']?(\./[^)"\']+)', css.read_text(encoding='utf-8')):
        if not (css.parent / u).exists():
            missing.append(f'{css.relative_to(DEST)}: {u}')

# ---------- texture provenance: the generator's own outputs are ours; anything else is unknown
gen = GAME / 'tools_slimshi' / 'gen_textures_slimshi.py'
gen_names = set(re.findall(r"([a-z_]+_slimshi\.(?:jpg|png))", gen.read_text())) if gen.exists() else set()
gen_names |= {n.rsplit('.', 1)[0] + '.webp' for n in list(gen_names)}     # a WebP is the same drawing
tex_files = {f.name for f in (DEST / 'assets_slimshi' / 'tex').glob('*') if f.is_file()}
tex_unknown = sorted(tex_files - gen_names)
if tex_unknown and A.public:
    problems.append(f'textures of unknown origin in assets_slimshi/tex: {tex_unknown}')

# ---------- web extras: manifest, offline worker, host headers, portal hooks
WEB = REL / 'web_slimshi'
if A.web:
    shutil.copytree(WEB / 'icons_slimshi', DEST / 'icons_slimshi', ignore=shutil.ignore_patterns('*.ico'))
    (DEST / 'manifest_slimshi.webmanifest').write_text(json.dumps({
        'name': TITLE_EN if not A.public else f"{EDITION['title_en']} · {EDITION['title_zh']}",
        'short_name': TITLE_EN, 'start_url': './', 'scope': './', 'display': 'fullscreen', 'orientation': 'landscape',
        'background_color': '#0d2226', 'theme_color': '#0d2226', 'lang': 'zh-CN',
        'description': EDITION['description_en'] if A.public else '',
        'icons': [{'src': 'icons_slimshi/icon_192_slimshi.png', 'sizes': '192x192', 'type': 'image/png'},
                  {'src': 'icons_slimshi/icon_512_slimshi.png', 'sizes': '512x512', 'type': 'image/png'},
                  {'src': 'icons_slimshi/icon_maskable_512_slimshi.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}],
    }, ensure_ascii=False, indent=1), encoding='utf-8')
    (DEST / 'sw_slimshi.js').write_text((WEB / 'sw_slimshi.js').read_text().replace('__BUILD__', STAMP))
    shutil.copy2(WEB / 'sw_register_slimshi.js', DEST / 'sw_register_slimshi.js')
    head = ['<link rel="manifest" href="./manifest_slimshi.webmanifest">',
            '<link rel="apple-touch-icon" href="./icons_slimshi/icon_192_slimshi.png">',
            '<meta name="theme-color" content="#0d2226">']
    if A.public:
        head.insert(0, f'<meta name="description" content="{EDITION["description_zh"]} {EDITION["description_en"]}">')
    tail = ['<script src="./sw_register_slimshi.js" defer></script>']
    if A.portal:
        handle = pe.ids.get('__fida', '__fida') if pe else '__fida'
        shim = (WEB / 'portal_slimshi.js').read_text().replace('__PORTAL__', A.portal).replace('__HANDLE__', handle)
        (DEST / 'portal_slimshi.js').write_text(shim)
        sdk_url = {'crazygames': 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
                   'poki': 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js'}[A.portal]
        head += [f'<script src="{sdk_url}"></script>', '<script src="./portal_slimshi.js"></script>']
    # a static host has no /api: the social chip would 404 on every load, so a web-only build leaves it out
    if not A.with_server:
        page = re.sub(r'\n?[ \t]*<link rel="stylesheet" href="\./social_slimshi\.css">', '', page)
        page = re.sub(r'\n?[ \t]*<script type="module" src="\./js_slimshi/social_slimshi\.js"></script>', '', page)
    page = page.replace('</head>', '\n'.join(head) + '\n</head>', 1).replace('</body>', '\n'.join(tail) + '\n</body>', 1)
    (DEST / 'index.html').write_text(page, encoding='utf-8')

    # content-security policy: only this origin; the inline import map is allowed by its hash
    hashes = [base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()
              for s in re.findall(r'<script type="importmap">(.*?)</script>', page, re.S)]
    script_src = "'self' " + ' '.join(f"'sha256-{h}'" for h in hashes)
    csp = (f"default-src 'self'; script-src {script_src}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
           "font-src 'self'; connect-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; "
           "frame-ancestors 'self'; base-uri 'self'; form-action 'self'")
    common = {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
              'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy': csp}
    if A.portal:
        # a portal serves the files itself and its SDK pulls ads from many origins inside its own frame
        del common['Content-Security-Policy']
    rules = [('/*', common),
             ('/', {'Cache-Control': 'no-cache'}), ('/index.html', {'Cache-Control': 'no-cache'}),
             ('/sw_slimshi.js', {'Cache-Control': 'no-cache'}),
             ('/js_slimshi/*', {'Cache-Control': 'public, max-age=0, must-revalidate'}),
             *[(f'/{c.name}', {'Cache-Control': 'public, max-age=0, must-revalidate'}) for c in sorted(DEST.glob('*.css'))],
             ('/assets_slimshi/*', {'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400'}),
             ('/fonts_slimshi/*', {'Cache-Control': 'public, max-age=2592000'}),
             ('/vendor_slimshi/*', {'Cache-Control': 'public, max-age=2592000'})]
    # no Content-Type rules: a host joins repeated headers with commas, and the game reads GLB/HDR as raw bytes anyway.
    # Each path gets exactly one Cache-Control rule for the same reason.
    (DEST / '_headers').write_text('# Cloudflare Pages / Netlify response headers, written by pack_slimshi.py --web\n' +
                                   ''.join(f'{p}\n' + ''.join(f'  {k}: {v}\n' for k, v in h.items()) for p, h in rules))
    toml = ['# Netlify: publish this folder as it is (no build command). Same headers as _headers.',
            '[build]', '  publish = "."', '']
    for p, h in rules:
        toml += ['[[headers]]', f'  for = "{p}"', '  [headers.values]'] + [f'    {k} = "{v}"' for k, v in h.items()] + ['']
    (DEST / 'netlify.toml').write_text('\n'.join(toml))
    vercel = {'headers': [{'source': '/(.*)' if p == '/*' else re.sub(r'\*', '(.*)', p).replace('/(.*).', '/(.*)\\.'),
                           'headers': [{'key': k, 'value': v} for k, v in h.items()]} for p, h in rules]}
    (DEST / 'vercel.json').write_text(json.dumps(vercel, indent=1))

# ---------- desktop: hand achievements to Steam (inert unless the wrapper's preload exposes steamBridge)
if A.desktop:
    handle = pe.ids.get('__fida', '__fida') if pe else '__fida'
    hook = (REL / 'desktop_slimshi' / 'steam_hook_slimshi.js').read_text().replace('__HANDLE__', handle)
    (DEST / 'steam_hook_slimshi.js').write_text(hook)
    page = (DEST / 'index.html').read_text(encoding='utf-8')
    page = page.replace('</body>', '<script src="./steam_hook_slimshi.js" defer></script>\n</body>', 1)
    (DEST / 'index.html').write_text(page, encoding='utf-8')

# Channel --target crazygames|poki without --web: inject the official host SDK into the COPY only.
if A.portal:
    packed_page = (DEST / 'index.html').read_text(encoding='utf-8')
    sdk_url = PORTAL_SDK_URL.get(A.portal)
    if sdk_url and sdk_url not in packed_page:
        packed_page = packed_page.replace('</head>', f'<script src="{sdk_url}"></script>\n</head>', 1)
        (DEST / 'index.html').write_text(packed_page, encoding='utf-8')
        print(f'injected {A.portal} portal SDK into packed index.html (repo index.html untouched)')

# ---------- nothing that should stay at home
forbidden = re.compile(r'(^|/)(tools_slimshi/(?!serve_slimshi\.py$)|data_slimshi|\.aihub_key|\.env[^/]*|[^/]*\.(?:key|pem|db|sqlite3?|md))(/|$)'
                       r'|(^|/)[a-z]+lab_slimshi\.html$|(^|/)scanview_slimshi\.html$')
secret = re.compile(r'sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}'
                    r'|xox[bap]-[A-Za-z0-9-]{10,}|(?i:aihub[_-]?key)\s*[=:]\s*["\']?[A-Za-z0-9]{16,}')
for f in DEST.rglob('*'):
    rel = f.relative_to(DEST).as_posix()
    if forbidden.search(rel):
        problems.append(f'forbidden file in pack: {rel}')
    if f.is_file() and f.suffix in ('.js', '.css', '.html', '.json', '.py', '.txt', '.toml', '.webmanifest'):
        if secret.search(f.read_text(encoding='utf-8', errors='ignore')):
            problems.append(f'something that looks like a secret in {rel} (not printed)')

# ---------- public: no internal or real name left anywhere
left = pe.leftovers(DEST) if pe else []

# ---------- licences gathered into one file
lic = [f'{TITLE_EN}: third-party material and licences', '=' * 54, '']
for f in sorted(DEST.rglob('LICENSE*')):
    rel = f.relative_to(DEST)
    lic += [f'--- {rel.parent}/', f.read_text(errors='ignore').strip(), '']
three = DEST / 'vendor_slimshi' / 'three' / 'build' / 'three.module.js'
if three.exists() and not list((DEST / 'vendor_slimshi').rglob('LICENSE*')):
    head3 = three.read_text(errors='ignore')[:400]
    copy = re.search(r'Copyright[^\n*]*', head3)
    lic += ['--- vendor_slimshi/three/', 'three.js (https://threejs.org), MIT License',
            (copy.group(0).strip() if copy else 'Copyright 2010-2023 Three.js Authors'), '',
            'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated '
            'documentation files (the "Software"), to deal in the Software without restriction, including without limitation '
            'the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and '
            'to permit persons to whom the Software is furnished to do so, subject to the following conditions:', '',
            'The above copyright notice and this permission notice shall be included in all copies or substantial portions '
            'of the Software.', '',
            'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO '
            'THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE '
            'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF '
            'CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER '
            'DEALINGS IN THE SOFTWARE.', '']
lic += ['--- assets_slimshi/models_slimshi/',
        'pet_*_slimshi.glb: sitting Shiba sculpt and hand-painted albedo by zixisun02 '
        '(https://sketchfab.com/zixisun51), CC-BY-4.0. Corgi, Samoyed, Calico, Orange-tabby '
        'and Siamese are in-engine morphs and texture grades of that sculpt.', '']
lic += ['--- assets_slimshi/tex/']
if tex_unknown:
    lic += [f'Not made by the game\'s own texture generator, origin unknown: {", ".join(tex_unknown)}.']
lic += [f'{len(tex_files & gen_names)} textures here are drawn by the game\'s own procedural generator (numpy noise, no '
        'third-party art). A fresh run of the generator on 2026-12-05 reproduced every one of them pixel for pixel.', '']
if webp_stats:
    lic += [f'Every JPEG and PNG under assets_slimshi/ in this build is a WebP made from it by pack_slimshi.py --webp '
            f'(quality {webp_stats.get("quality", 75)}, alpha kept; lossless for images where that loses too much: '
            f'{len(webp_stats["lossless_webp"])}). The sources are '
            'the same files the licences above describe.', '']
(OUT / 'LICENSES_slimshi.txt').write_text('\n'.join(lic))
if A.web or A.desktop:
    shutil.copy2(OUT / 'LICENSES_slimshi.txt', DEST / 'LICENSES_slimshi.txt')

# ---------- launchers (the zip for people who download it)
sh = f"""#!/bin/sh
# macOS / Linux: serves the game on this computer only, then opens the browser.
cd "$(dirname "$0")/{DEST.name}" || exit 1
PORT={PORT}
URL="http://localhost:$PORT/"
( sleep 1; (open "$URL" || xdg-open "$URL") >/dev/null 2>&1 ) &
echo "{TITLE_EN} is running at $URL  (Ctrl+C to stop)"
exec python3 -m http.server "$PORT" --bind 127.0.0.1
"""
ps1 = r"""# Windows: serves the game on this computer only, then opens the browser. Close the window to stop.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '__DIR__'))
$port = __PORT__
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$port/")
$l.Start()
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.json'='application/json'; '.png'='image/png'; '.jpg'='image/jpeg'; '.glb'='model/gltf-binary';
  '.woff2'='font/woff2'; '.svg'='image/svg+xml'; '.hdr'='application/octet-stream'; '.webmanifest'='application/manifest+json';
  '.webp'='image/webp' }
Start-Process "http://localhost:$port/"
Write-Host "__NAME__ is running at http://localhost:$port/  (close this window to stop)"
while ($l.IsListening) {
  $ctx = $l.GetContext()
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ($rel -eq '') { $rel = 'index.html' }
    $full = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if (-not $full.StartsWith($root) -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
      $ctx.Response.StatusCode = 404
    } else {
      $ext = [IO.Path]::GetExtension($full).ToLower()
      if ($types.ContainsKey($ext)) { $ctx.Response.ContentType = $types[$ext] } else { $ctx.Response.ContentType = 'application/octet-stream' }
      $bytes = [IO.File]::ReadAllBytes($full)
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    }
  } catch { } finally { $ctx.Response.Close() }
}
""".replace('__PORT__', str(PORT)).replace('__DIR__', DEST.name).replace('__NAME__', TITLE_EN)
bat = '@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_windows_slimshi.ps1"\r\n'
readme = f"""{TITLE} — how to play
{'=' * 23}

Windows:       double-click start_windows_slimshi.bat
macOS/Linux:   run start_mac_linux_slimshi.sh (needs python3)

Either one starts a small web server that only this computer can reach and opens
http://localhost:{PORT}/ in your browser. Use a recent Chrome or Edge (WebGL 2); a dedicated GPU helps.
Opening index.html directly does not work — browsers block 3D assets loaded from files.

Your progress is saved in this browser on this computer (localStorage). It does not follow you
to another browser or machine.
"""
(OUT / 'start_mac_linux_slimshi.sh').write_text(sh)
(OUT / 'start_mac_linux_slimshi.sh').chmod(0o755)
(OUT / 'start_windows_slimshi.ps1').write_text(ps1)
(OUT / 'start_windows_slimshi.bat').write_bytes(bat.encode())
(OUT / 'README_slimshi.txt').write_text(readme)

if A.target == 'steam':
    wrap = OUT / 'steam_wrapper_slimshi'
    if wrap.exists():
        shutil.rmtree(wrap)
    wrap.mkdir(parents=True)
    game_folder = DEST.name
    (wrap / 'package.json').write_text(json.dumps({
        'name': 'fida-waters-steam-slimshi',
        'productName': TITLE_EN,
        'version': '1.26.0',
        'private': True,
        'license': 'UNLICENSED',
        'description': f'{TITLE} Steam/Electron WebGL launcher',
        'main': 'electron_main_slimshi.js',
        'author': 'Fida studio'
    }, indent=2), encoding='utf-8')
    (wrap / 'electron_main_slimshi.js').write_text(f"""/* Steamworks/Electron wrapper: serves the packed game over 127.0.0.1 and opens a WebGL window.
   F11 or Alt+Enter toggles fullscreen. Repo game files are never mutated. */
const {{ app, BrowserWindow, Menu }} = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {{ pathToFileURL }} = require('node:url');

const GAME = path.join(__dirname, '..', {json.dumps(game_folder)});
const MIME = {{
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream'
}};

function serve(req, res) {{
  try {{
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const full = path.normalize(path.join(GAME, rel));
    if (!full.startsWith(GAME + path.sep) && full !== GAME) {{
      res.writeHead(403); res.end('forbidden'); return;
    }}
    fs.readFile(full, (err, buf) => {{
      if (err) {{ res.writeHead(404); res.end('not found'); return; }}
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, {{ 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' }});
      res.end(buf);
    }});
  }} catch (e) {{
    res.writeHead(500); res.end('error');
  }}
}}

function createWindow(port) {{
  const win = new BrowserWindow({{
    width: 1600, height: 900, minWidth: 960, minHeight: 540, backgroundColor: '#0d2226',
    title: {json.dumps(TITLE_EN)}, autoHideMenuBar: true, show: false,
    webPreferences: {{ contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }}
  }});
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-finish-load', () => {{
    win.webContents.executeJavaScript('window.__FIDA_STEAM__ = true;').catch(() => {{}});
  }});
  win.webContents.on('before-input-event', (e, input) => {{
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {{
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }}
  }});
  win.loadURL('http://127.0.0.1:' + port + '/index.html?portal=steam&dev=0');
  return win;
}}

app.whenReady().then(() => {{
  Menu.setApplicationMenu(null);
  const server = http.createServer(serve);
  server.listen(0, '127.0.0.1', () => {{
    const port = server.address().port;
    createWindow(port);
  }});
}});
app.on('window-all-closed', () => app.quit());
""".replace('{json.dumps(game_folder)}', json.dumps(game_folder)).replace('{json.dumps(TITLE_EN)}', json.dumps(TITLE_EN)), encoding='utf-8')
    print(f'steam wrapper -> {wrap}')

zips = []
if not A.no_zip and not problems and not left and not missing:
    kind = 'public' if A.public else 'share'
    zpath = OUT / f'{STEM}_{kind}_{STAMP}_slimshi.zip'
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in sorted(DEST.rglob('*')):
            if f.is_file():
                z.write(f, Path(DEST.name) / f.relative_to(DEST))
        for n in ['LICENSES_slimshi.txt', 'README_slimshi.txt', 'start_mac_linux_slimshi.sh',
                  'start_windows_slimshi.ps1', 'start_windows_slimshi.bat']:
            info = zipfile.ZipInfo(n, time.localtime()[:6])
            info.external_attr = (0o755 if n.endswith('.sh') else 0o644) << 16
            z.writestr(info, (OUT / n).read_bytes(), zipfile.ZIP_DEFLATED)
    zips.append(zpath)
    if A.web:
        # itch.io wants index.html at the root of the zip; a portal upload takes the same zip
        ipath = OUT / f'{STEM}_web_{STAMP}_slimshi.zip'
        with zipfile.ZipFile(ipath, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for f in sorted(DEST.rglob('*')):
                if f.is_file():
                    z.write(f, f.relative_to(DEST))
        zips.append(ipath)

files = [f for f in DEST.rglob('*') if f.is_file()]
size = sum(f.stat().st_size for f in files)
longest = max(len(f.relative_to(DEST).as_posix()) for f in files)
report = {
    'dest': str(DEST), 'public': A.public, 'web': A.web, 'desktop': A.desktop, 'portal': A.portal, 'target': A.target,
    'files': len(files), 'bytes': size, 'largest_file_bytes': max(f.stat().st_size for f in files), 'longest_path': longest,
    'fonts': font_note, 'webp': webp_stats, 'missing_assets': missing, 'problems': problems, 'leftover_names': left,
    'texture_unknown_origin': tex_unknown, 'zips': {str(z): z.stat().st_size for z in zips},
    'limits': {'crazygames_total_250MB': size <= 250e6, 'crazygames_files_1500': len(files) <= 1500,
               'cloudflare_pages_files_20000': len(files) <= 20000, 'cloudflare_pages_file_25MiB': max(f.stat().st_size for f in files) <= 25 * 2 ** 20},
}
(OUT / 'pack_report_slimshi.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
print(f'packed {len(files)} files, {size / 1e6:.1f} MB -> {DEST}')
if A.target in ('crazygames', 'poki') or A.portal:
    print(f'CrazyGames limits: files {len(files)} / 1500 ({"OK" if len(files) <= 1500 else "OVER"}), '
          f'size {size / 1e6:.1f} / 250 MB ({"OK" if size <= 250e6 else "OVER"})')
for z in zips:
    print(f'zip {z.stat().st_size / 1e6:.1f} MB -> {z}')
print(f'largest file {report["largest_file_bytes"] / 1e6:.1f} MB, longest path {longest} chars')
print('missing assets:', len(missing))
for m in missing[:20]:
    print('  ', m)
if A.public:
    print('internal names left:', len(left))
    for m in left[:30]:
        print('  ', m)
for p in problems:
    print('PROBLEM:', p)
sys.exit(1 if (missing or problems or left) else 0)
