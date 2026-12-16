#!/usr/bin/env python3
"""Regenerate the two local WOFF2 subsets used by ISOTHERM.

Usage (from the repository root, Python 3.10+):
    python -m pip install fonttools brotli
    python scripts/fonts/build-font-subsets.py

The full upstream fonts are downloaded into .cache/font-work and never committed.
Inputs: official Noto Sans SC variable TTF (Google Fonts, SIL OFL 1.1) and
Fontsource's packaged Noto Serif SC 900 Simplified Chinese WOFF2 (SIL OFL 1.1).
Outputs: src/assets/fonts/noto-sans-sc-wght-subset.woff2 (variable 100-900) and
src/assets/fonts/noto-serif-sc-900-subset.woff2 (display 900). Licenses live in
src/assets/fonts/OFL-*.txt. Re-run whenever user-visible copy adds new glyphs.
"""
from __future__ import annotations

import hashlib
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache' / 'font-work'
OUT = ROOT / 'src' / 'assets' / 'fonts'

SOURCES = {
    'noto-sans-sc-wght-subset.woff2': {
        'input': 'NotoSansSC-VF.ttf',
        'url': 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf',
        'sha256': 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da',
    },
    'noto-serif-sc-900-subset.woff2': {
        'input': 'noto-serif-sc-chinese-simplified-900-normal.woff2',
        'url': 'https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-sc@5.3.2/files/noto-serif-sc-chinese-simplified-900-normal.woff2',
        'sha256': '0c7048b14c7c687c1b45976914c5ab079933bd98426a1b29b58c06eac12d363e',
    },
}
TEXT_SUFFIXES = {'.css', '.glsl', '.html', '.json', '.md', '.ts', '.tsx'}
# Symbols used in formatted prices, weather and arrows even when no single
# template literal contains them next to Chinese text.
EXTRA_SYMBOLS = '￥¥°℃×÷±≤≥→←↑↓·—–…“”‘’「」『』《》【】、。，；：？！（）：；'


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch_source(name: str, spec: dict[str, str | None]) -> Path:
    target = CACHE / spec['input']
    expected = spec['sha256']
    if not target.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(spec['url'], headers={'User-Agent': 'ISOTHERM-font-builder/1.0'})
        with urllib.request.urlopen(request, timeout=180) as response:
            data = response.read()
        if expected and digest(data) != expected:
            raise SystemExit(f'Checksum mismatch while downloading {name}; refusing to continue.')
        target.write_bytes(data)
    if expected and digest(target.read_bytes()) != expected:
        raise SystemExit(f'Cached {target} does not match the pinned checksum.')
    return target


def site_characters() -> str:
    chars = {chr(code) for code in range(0x20, 0x7F)}
    files = [ROOT / 'index.html', *sorted((ROOT / 'src').rglob('*'))]
    for path in files:
        if not path.is_file() or path.suffix not in TEXT_SUFFIXES or 'assets/fonts' in path.parts:
            continue
        chars.update(path.read_text(encoding='utf-8'))
    chars.update(EXTRA_SYMBOLS)
    return ''.join(sorted(char for char in chars if ord(char) >= 0x20 and not char.isspace()))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    chars_file = CACHE / 'chars.txt'
    chars_file.write_text(site_characters(), encoding='utf-8')
    print(f'Site copy covers {len(chars_file.read_text(encoding="utf-8"))} requested characters.')
    if '--print-source-hashes' in sys.argv:
        for name, spec in SOURCES.items():
            path = fetch_source(name, spec)
            print(name, 'source sha256 =', digest(path.read_bytes()))
        return
    for name, spec in SOURCES.items():
        source = fetch_source(name, spec)
        target = OUT / name
        subprocess.run([sys.executable, '-m', 'fontTools.subset', str(source), '--text-file=' + str(chars_file), '--flavor=woff2', '--output-file=' + str(target), '--layout-features=*', '--no-hinting'], check=True)
        print(f'{name}: {target.stat().st_size:,} bytes, sha256 {digest(target.read_bytes())}')


if __name__ == '__main__':
    main()
