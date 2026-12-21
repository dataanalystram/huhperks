#!/usr/bin/env python3
"""Photo plates for the v5 Google Wallet hero (roadmap3, 21 Dec 2026).

The editor preview draws the card's photo (public/brand/bg/<id>.webp) behind the stamps with preserveAspectRatio
"slice" in the 480x185 band. The Worker cannot decode WebP or JPEG, so each photo is pre-scaled here to the band's
height in hero pixels (185 x 1032/480 = 398 px) and saved as an indexed PNG of at most 40 colours that the Worker's
png-decode reads:
  public/brand/wallet/plate/<id>.png      1167 x 398 (the photo's own 760:259 shape)
40 colours leave room in the hero's 256-colour palette for the tint (worked out once per plate colour) and the stamps,
and keep all 28 plates near 1.3 MB of static assets. The Worker picks the crop (left / centre / right) and the tint.
Needs Pillow. Run after scripts/backgrounds.mjs:  python3 scripts/wallet-plates.py   (optional: optipng -o3 on the output)
"""
import json
import os
import re

from PIL import Image

COLOURS = 40
size = open('scripts/lib/plate-size.mjs', encoding='utf8').read()  # one source for the size (card-scene.ts mirrors it)
W = int(re.search(r'PLATE_W = (\d+)', size).group(1))
H = int(re.search(r'PLATE_H = (\d+)', size).group(1))
photos = json.load(open('src/themes/backgrounds.json', encoding='utf8'))['photos']
os.makedirs('public/brand/wallet/plate', exist_ok=True)
total = 0
for p in photos:
    out = f"public/brand/wallet/plate/{p['id']}.png"
    im = Image.open(f"public/brand/bg/{p['id']}.webp").convert('RGB').resize((W, H), Image.LANCZOS)
    # fast octree, no dither: smallest files and the lowest error of Pillow's quantisers on these photos
    im.quantize(colors=COLOURS, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(out, optimize=True)
    total += os.path.getsize(out)
print(f'plates: {len(photos)}, {total // 1024} KiB')
