#!/usr/bin/env python3
"""Render Today artwork as a transparent, single-play skateboard GIF per stock icon.
Requires Node.js, Inkscape and Pillow. No network or proprietary assets.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import math
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist/assets/brand-motion'
SIZE = (208, 188)
FRAMES = 10


def motion(svg, colors, phase):
    for name in ('lime', 'coral', 'cream'):
        svg = svg.replace(f'class="arc-{name}"', f'fill="{colors[name]}"')
    svg = svg.replace('stroke="currentColor"', f'stroke="{colors["ink"]}"')
    svg = svg.replace('class="arc-track"', 'opacity=".42"')
    # A gentle two-stage kick, one landing. First/last poses exactly match the vector.
    pulse = math.sin(math.pi * phase) ** 2
    lean = math.sin(phase * 2 * math.pi) * pulse
    x = 7 * pulse
    y = -5 * pulse + 1.5 * abs(lean)
    transform = f'translate({x:.3f} {y:.3f}) rotate({-10 + lean * 5:.3f} 124 102)'
    svg = svg.replace('rotate(-10 124 102)', transform)
    svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    return svg


def render(kind, svg, colors):
    frames, durations = [], []
    with tempfile.TemporaryDirectory(prefix=f'brand-motion-{kind}-') as temp:
        path = Path(temp) / 'frame.svg'
        for i in range(FRAMES):
            path.write_text(motion(svg, colors, i / (FRAMES - 1)), encoding='utf-8')
            png = subprocess.run(
                ['inkscape', str(path), '--export-type=png', '--export-filename=-', '--export-width=' + str(SIZE[0])],
                capture_output=True, check=True,
            ).stdout
            with Image.open(BytesIO(png)) as image:
                rgba = image.convert('RGBA')
                assert rgba.size == SIZE, rgba.size
                # GIF alpha is binary. Reserve the last palette entry for transparency.
                mask = rgba.getchannel('A').point(lambda alpha: 255 if alpha < 105 else 0)
                pal = rgba.convert("RGB").quantize(colors=23, method=Image.Quantize.MEDIANCUT)
                pal.paste(23, mask=mask)
                pal.info['transparency'] = 23
                frames.append(pal)
            durations.append(180 if i == 0 else 360 if i == FRAMES - 1 else 120)
        target = OUT / f'{kind}.gif'
        frames[0].save(target, save_all=True, append_images=frames[1:], duration=durations,
                       transparency=23, disposal=2, optimize=True)
        with Image.open(target) as gif:
            assert gif.n_frames == FRAMES
            assert 'loop' not in gif.info
            base = Image.new("RGBA", gif.size, (66, 46, 213, 255))
            visible = lambda: Image.alpha_composite(base, gif.convert("RGBA"))
            start = visible()
            gif.seek(FRAMES // 2)
            assert ImageChops.difference(start, visible()).getbbox(alpha_only=False)
            gif.seek(FRAMES - 1)
            assert not ImageChops.difference(start, visible()).getbbox(alpha_only=False)
    return target.name, target.stat().st_size


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--icon', choices=None, help='Build only the named stock icon')
    args = parser.parse_args()
    source = json.loads(subprocess.check_output(['node', str(ROOT / 'scripts/export-brand-vectors.mjs')]))
    OUT.mkdir(parents=True, exist_ok=True)
    art = [(key, svg) for key, svg in source['art'] if not args.icon or args.icon == key]
    if not art:
        parser.error('unknown stock icon')
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name, size in pool.map(lambda row: render(*row, source['colors']), art):
            print(f'{name}: {size:,} bytes', flush=True)


if __name__ == '__main__':
    main()
