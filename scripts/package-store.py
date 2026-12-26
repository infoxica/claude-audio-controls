"""Assemble verified store drafts and Storelit exports without contacting a store."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from struct import unpack
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--storelit', type=Path, default=Path.home() / 'Storelit/Claude Audio Controls/exports')
args = parser.parse_args()
version = json.loads((root / 'package.json').read_text(encoding='utf8'))['version']
listings = (root / 'docs/STORE-LISTINGS.md').read_text(encoding='utf8')
files = {f'docs/{name}': (root / 'docs' / name).read_bytes() for name in (
    'STORE-FIELDS.md', 'STORE-LISTING-EN.txt', 'STORE-LISTINGS.md', 'STORE-EDIT-STATUS.md'
)}
rows = []


def image(file, size, rgb=True):
    data = file.read_bytes()
    if (not data.startswith(b'\x89PNG\r\n\x1a\n') or unpack('>II', data[16:24]) != size
            or (rgb and data[24:26] != b'\x08\x02')):
        raise ValueError(f'Check PNG dimensions or color type of {file}')
    return data


files['chrome-web-store/icon-128.png'] = image(root / 'public/icons/icon-128.png', (128, 128), False)
logo = image(root / 'assets/store/logo-300.png', (300, 300), False)
files['edge-addons/logo-300.png'] = logo
with ZipFile(root / f'dist-zip/claude-audio-controls-v{version}.zip') as package:
    catalog_ids = {p.split('/')[1] for p in package.namelist() if p.startswith('_locales/')}
    for section in re.split(r'^## ', listings, flags=re.M)[1:]:
        code = section.splitlines()[0]
        locale = 'no' if code == 'nb' else code.replace('-', '_')
        catalog_ids.remove(locale)
        messages = json.loads(package.read(f'_locales/{locale}/messages.json'))
        title = messages['extensionName']['message']
        summary = messages['extensionDescription']['message']
        body = section.split('### Description\n\n')[1].strip()
        if not section.startswith(f'{code}\n\n### Title\n\n{title}\n\n### Summary\n\n{summary}\n\n'):
            raise ValueError(f'Rebuild package or store copy for {code}')
        directory = root / 'build/edge-store-listings' / code
        if ((directory / 'description.txt').read_text(encoding='utf8').strip() != body
                or (directory / 'logo.png').read_bytes() != logo):
            raise ValueError(f'Rebuild the public Edge copy for {code}')
        if not 250 <= len(body) <= 10000 or re.search(r'workers\.dev|ChatGPT|OpenAI|\bChrome\b|\bEdge\b|undefined', body, re.I):
            raise ValueError(f'Check listing copy for {code}')
        rows.append(dict(code=code, locale=locale, title=title, summary=summary, body=body))
        for field, value in [('title', title), ('summary', summary), ('description', body)]:
            files[f'chrome-web-store/{locale}/{field}.txt'] = value.encode()
        files[f'edge-addons/{code}/description.txt'] = body.encode()
        files[f'edge-addons/{code}/logo.png'] = logo
    if catalog_ids or len(rows) != 55:
        raise ValueError(f'Check package locales, missing descriptions for {catalog_ids}')

for store, large in [('chrome-web-store', 'marquee'), ('edge-addons', 'large')]:
    artwork = {f'screenshot-{i:02}.png': (1280, 800) for i in range(1, 6)}
    artwork['promo-small-440x280.png'] = (440, 280)
    artwork[f'promo-{large}-1400x560.png'] = (1400, 560)
    for name, size in artwork.items():
        files[f'{store}/{name}'] = image(args.storelit / store / name, size)
    if len({files[f'{store}/{name}'] for name in artwork}) != len(artwork):
        raise ValueError(f'Duplicate artwork in {store}')

data = json.dumps(rows, ensure_ascii=False).replace('<', r'\u003c')
digest = hashlib.sha256(data.encode()).hexdigest()[:16]
template = (root / 'scripts/store-review.html').read_text(encoding='utf8')
files['Review.html'] = template.replace('__DIGEST__', digest).replace('__VERSION__', version).replace('__LISTINGS__', data).encode()
out = args.storelit.resolve(strict=True).parent
archive = out / f'Claude-Audio-Controls-{version}-Store-Kit.zip'
with ZipFile(archive, 'w', ZIP_DEFLATED) as output:
    for path, content in sorted(files.items()):
        output.writestr(path, content)
with ZipFile(archive) as check:
    if check.testzip() or set(check.namelist()) != set(files):
        raise ValueError('Store archive validation failed')
(out / f'Review-{version}.html').write_bytes(files['Review.html'])
print(f'Verified {len(rows)} locales and {len(files)} files in {archive}')
