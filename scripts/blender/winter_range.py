"""Bake Winter's far terrain with Blender's ridged multifractals.

blender --background --python scripts/blender/winter_range.py
No scene objects or camera required. X spans -1..1 radians of azimuth. The
height field is viewed along +Y at infinity. Store diffuse moon visibility,
sky exposure on the snow and coverage. The game supplies all the colours.
"""
from pathlib import Path
import struct
import zlib

from mathutils.noise import ridged_multi_fractal
import numpy as np


WIDTH, DEPTH, HEIGHT = 2560, 480, 320
# Angular composition, in particular the two open stretches beside a solo well.
# X, distance into the range, altitude and gradients either side of the divide.
SUMMITS = (
    (-.94, .24, .182, .64, .48), (-.75, .19, .232, .83, .91),
    (-.57, .27, .188, .43, .58), (-.49, .20, .211, .68, .74),
    (-.405, .21, .262, 1.17, .68), (-.324, .23, .241, .68, 1.09),
    (-.238, .17, .188, .76, .64), (-.102, .26, .165, .62, .53),
    (.035, .24, .149, .49, .68), (.135, .215, .194, .45, .68),
    (.218, .24, .207, .56, .8), (.285, .26, .263, .97, .68),
    (.382, .20, .206, .71, .72), (.51, .28, .185, .54, .62),
    (.784, .21, .222, .53, 1.05), (.885, .24, .215, .86, .71),
)


def sculpt():
    x = np.linspace(-1, 1, WIDTH, dtype=np.float32)[None, :]
    y = np.linspace(0, .38, DEPTH, dtype=np.float32)[:, None]
    h = np.full((DEPTH, WIDTH), .096, np.float32)
    for i, (cx, cy, high, left, right) in enumerate(SUMMITS):
        d = cy - y
        dx = x - cx + (.29 * np.sin(i * 19)) * d
        width = np.where(dx < 0, left, right)
        ridge = np.maximum(abs(dx) * width, abs(d) * .68)
        shoulder = np.minimum(abs(dx) * width, abs(d) * .68)
        h = np.maximum(h, high - ridge - shoulder * .38)
    # Persistent spurs toward the lake. Smaller ribs break the rock faces.
    rock = np.empty_like(h)
    for j in range(DEPTH):
        for i in range(WIDTH):
            rock[j, i] = ridged_multi_fractal(
                (i * .012 + 13.3, j * .008 + 4.7, 5.2), .94, 2.08, 6, 1, 1.92)
    h += (rock - 1.25) * .026
    return h - np.maximum(0, .16 - y) * .83


def light(h):
    dy, dx = np.gradient(h, 2 / WIDTH)
    nz = 1 / np.sqrt(1 + dx * dx + dy * dy)
    diffuse = np.clip((.49 - dx * .84 - dy * .23) * nz, 0, 1)
    # Shadow the gullies. Obstructions further from the face have a wider penumbra.
    shadow = np.zeros_like(h)
    for offset in (2, 4, 7, 11, 16, 23, 31, 44, 60, 84, 116, 152):
        along = round(offset * .27)
        rise = (h[along:, offset:] - h[:-along, :-offset]) / (offset * 2 / WIDTH)
        shade = shadow[:-along, :-offset]
        np.maximum(shade, np.clip((rise - .42) * 3.2, 0, 1), out=shade)
    snow = np.clip((nz - .42) * 3.45, .09, 1)
    return diffuse * (1 - shadow * .92) * snow, (.27 + .73 * nz) * snow


def project(h, sun, sky):
    # First intercept on each ray, interpolating the exposed span of each facet.
    # Four vertical subsamples keep the skyline crisp as the lens drifts.
    cover = np.zeros((HEIGHT * 4, WIDTH, 3), dtype=np.float32)
    summit = np.zeros(WIDTH, dtype=np.int32)
    z = (h - .05) * 4 * HEIGHT / .25
    for j in range(1, DEPTH):
        end = np.maximum(summit, np.clip(np.rint(z[j]).astype(np.int32), 0, HEIGHT * 4))
        for k in range(int(np.max(end - summit))):
            ix = np.flatnonzero(summit + k < end)
            iy = summit[ix] + k
            w = np.clip((iy + .5 - z[j - 1, ix]) / np.maximum(.001, z[j, ix] - z[j - 1, ix]), 0, 1)
            for channel, field in enumerate((sun, sky)):
                cover[iy, ix, channel] = field[j - 1, ix] * (1 - w) + field[j, ix] * w
            cover[iy, ix, 2] = 1
        summit = end
    return np.rint(cover.reshape(HEIGHT, 4, WIDTH, 3).mean(axis=1)[::-1] * 255).astype('uint8')


def chunk(tag, data):
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))


def bake():
    terrain = sculpt()
    pixels = project(terrain, *light(terrain))
    # Lossless data, no colour transform.
    target = Path(__file__).resolve().parents[2] / 'src/themes/winter/assets/winter-range.png'
    data = b''.join(b'\x00' + row.tobytes() for row in pixels)
    target.write_bytes(b'\x89PNG\r\n\x1a\n' +
                       chunk(b'IHDR', struct.pack('>IIBBBBB', WIDTH, HEIGHT, 8, 2, 0, 0, 0)) +
                       chunk(b'IDAT', zlib.compress(data, 9)) + chunk(b'IEND', b''))
    return {'size': target.stat().st_size, 'top': float(terrain.max())}


if __name__ == '__main__':
    print(bake())
