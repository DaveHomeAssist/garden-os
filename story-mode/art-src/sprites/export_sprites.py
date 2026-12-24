#!/usr/bin/env python3
"""Export the crop billboard sprites Story Mode ships.

Masters: the full-colour RGBA PNGs in this folder (256x256 crops, 1024x256
four-stage growth strips). They are the source of truth and are not bundled.
Output: story-mode/assets/textures/<name>.webp, the only copies Vite ships
(the sprite loader's dynamic URL bundles every file in that folder).

Lossy colour at QUALITY, lossless alpha (alpha_quality=100) so billboard
edges stay exact, and exact=True so colour under transparent pixels is kept
for mipmap filtering. Re-run after replacing or adding a master:

    python3 story-mode/art-src/sprites/export_sprites.py
"""
import glob
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'textures'))
QUALITY = int(os.environ.get('SPRITE_WEBP_QUALITY', '92'))


def main():
    masters = sorted(glob.glob(os.path.join(HERE, '*.png')))
    if not masters:
        raise SystemExit(f'no PNG masters in {HERE}')
    total_in = total_out = 0
    for path in masters:
        name = os.path.splitext(os.path.basename(path))[0]
        image = Image.open(path)
        if image.mode != 'RGBA':
            raise SystemExit(f'{name}.png must be RGBA so billboards stay transparent (got {image.mode})')
        target = os.path.join(OUT, name + '.webp')
        image.save(target, 'WEBP', quality=QUALITY, method=6, alpha_quality=100, exact=True)
        total_in += os.path.getsize(path)
        total_out += os.path.getsize(target)
    print(f'wrote {len(masters)} sprites: {total_in} PNG bytes -> {total_out} WebP bytes (quality {QUALITY})')


if __name__ == '__main__':
    main()
