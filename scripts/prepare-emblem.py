"""Generate AVIF/WebP emblem alternatives from the original transparent PNGs.

The PNG masters stay in images/ as the <picture> fallback; hero/emblem AVIF keeps
the 320px master's alpha channel so it can be served to 3x mobile screens under 10 KB.
Run from the repository root: python scripts/prepare-emblem.py
"""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
images = root / 'images'

# (source, target width, AVIF quality, WebP quality)
variants = [
    ('emblem-320.png', 320, 45, 80),
    ('emblem-320.png', 160, 62, 80),
    ('emblem-180.png', 180, 62, 82),
    ('emblem-64.png', 64, 70, 85),
]

for source, width, avif_quality, webp_quality in variants:
    with Image.open(images / source) as original:
        image = original.convert('RGBA')
        if image.width != width:
            height = round(image.height * width / image.width)
            image = image.resize((width, height), Image.Resampling.LANCZOS)
        stem = f'emblem-{width}'
        image.save(images / f'{stem}.avif', format='AVIF', quality=avif_quality, speed=0)
        image.save(images / f'{stem}.webp', format='WEBP', quality=webp_quality, method=6)
        print(stem, image.size, (images / f'{stem}.avif').stat().st_size, (images / f'{stem}.webp').stat().st_size)
