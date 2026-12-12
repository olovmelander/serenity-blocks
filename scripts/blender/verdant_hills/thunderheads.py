"""Light the tall, distant cumulus seen across Verdant Hills.

Run with Blender's bundled numpy. Units below are voxels. Each station stands on
its own condensation shelf, with turbulent cauliflower lobes on its shoulders.
Scan toward the eye and the sun through the SAME density grid. Save the two
integrals premultiplied by cloud cover in an opaque data texture, so the sky
can relight the whole bank from dawn to dusk with one filtered texture read.
No scene edits, external files or Python packages required.
"""
from pathlib import Path
import struct
import zlib

import numpy as np


def write_map(path, rgb):
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))

    height, width = rgb.shape[:2]
    # PNG Sub filter. Completely transparent sky is all zeros.
    rows = np.diff(rgb, axis=1, prepend=np.zeros_like(rgb[:, :1]))
    pixels = b''.join(b'\x01' + row.tobytes() for row in rows[::-1])
    path.write_bytes(b'\x89PNG\r\n\x1a\n'
                     + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(pixels, 9)) + chunk(b'IEND', b''))


def expand(field, axis, step, size):
    u = np.arange(size, dtype='f') / step
    i = u.astype('i')
    f = u - i
    shape = [1, 1, 1]
    shape[axis] = -1
    t = (f * f * (3 - 2 * f)).reshape(shape)
    return field.take(i, axis) * (1 - t) + field.take(i + 1, axis) * t


def bank(seed, width, towers):
    rng = np.random.default_rng(seed)
    depth, height = 94, 352
    # Eye at negative z. Depth samples are spaced twice as far as x and y.
    field = np.full((depth, height, width), -60, 'f')

    def lobe(x, y, z, rx, ry, rz):
        ix = slice(max(0, int(x - rx - 22)), min(width, int(x + rx + 23)))
        iy = slice(max(0, int(y - ry - 22)), min(height, int(y + ry + 23)))
        iz = slice(max(0, int((z - rz - 22) / 2)), min(depth, int((z + rz + 23) / 2)))
        dx = (np.arange(width, dtype='f')[ix] - x) / rx
        dy = (np.arange(height, dtype='f')[iy] - y) / ry
        dz = (np.arange(depth, dtype='f')[iz] * 2 - z) / rz
        distance = (1 - np.sqrt(dx ** 2 + dy[None, :, None] ** 2 + dz[:, None, None] ** 2)) * min(rx, ry, rz)
        part = field[iz, iy, ix]
        # Smooth union on a small scale. It keeps a crease where billows touch.
        part[:] = np.maximum(part, distance) + np.maximum(0, 8 - np.abs(part - distance)) ** 2 / 32

    for x, y, r, aspect in towers:
        z = rng.uniform(76, 110)
        lobe(x, y, z, r * aspect, r, r * 0.88)
        for _ in range(round(14 * aspect)):
            a = rng.uniform(0, 2 * np.pi)
            radius = rng.uniform(0.27, 0.6) * r
            u = np.cos(a) * rng.uniform(0.5, 0.93)
            v = np.sin(a) * rng.uniform(0.4, 0.88)
            px, py = x + r * aspect * u, y + r * v
            pz = z + rng.uniform(-0.88, 0.55) * r
            lobe(px, py, pz, radius, radius * 0.94, radius)
            for _ in range(5):
                a = rng.uniform(-1.3, 4.0)
                k = radius * rng.uniform(0.21, 0.48)
                lobe(px + radius * 0.86 * np.cos(a), py + radius * 0.86 * np.sin(a),
                     pz + radius * rng.uniform(-0.7, 0.55), k, k, k)
    # A shallow, irregular base truncated by the level at which vapour condenses.
    y = np.arange(height, dtype='f')[:, None]
    np.minimum(field, (y - 31) * 1.4, out=field)
    for period, gain in [(36, 11), (16, 6), (8, 3.9), (4, 2.4), (2, 1.65)]:
        shape = [size // step + 2 for size, step in zip(field.shape, (period // 2, period, period))]
        noise = rng.uniform(-gain, gain, shape).astype('f')
        for axis, step in enumerate((period // 2, period, period)):
            noise = expand(noise, axis, step, field.shape[axis])
        field += noise
    np.clip((field + 3) / 10, 0, 1, out=field)
    # Optical depth looking up and to the right, a little into the picture.
    # March by rows, advecting the preceding row's depth along the light.
    sun = np.zeros_like(field)
    for j in range(height - 2, -1, -1):
        ray = sun[:, j + 1] + field[:, j + 1]
        horizontal = 0.35 * ray[:, :-1] + 0.65 * ray[:, 1:]
        sun[:-1, j, :-1] = 0.68 * horizontal[:-1] + 0.32 * horizontal[1:]
    light = np.zeros((height, width, 3), 'f')
    clear = np.ones_like(y + light[:, :, 0])
    for density, shadow in zip(field, sun):
        absorb = 1 - np.exp(-density * 0.29)
        weight = absorb * clear
        light[:, :, 0] += weight * (0.62 * np.exp(-shadow * 0.115) + 0.38 * np.exp(-shadow * 0.028))
        light[:, :, 1] += weight * (0.32 + 0.52 * y / height + 0.16 * np.exp(-shadow * 0.018))
        clear *= 1 - absorb
    light[:, :, 2] = 1 - clear
    return np.rint(light * 255).astype('B')


def bake(path):
    # The long low anvil, the updraught over the tarn, the windward towers
    # and a broken row of scud. Clear air on both sides of each section.
    skyline = np.concatenate([
        bank(605, 768, [(173, 57, 34, 2.4), (302, 81, 57, 2), (396, 123, 80, 1.2),
                        (510, 88, 56, 1.25), (574, 60, 33, 2.6)]),
        bank(281, 768, [(197, 54, 29, 2.2), (294, 72, 53, 1.65), (406, 96, 74, 1.72),
                        (452, 190, 88, 0.95), (511, 132, 58, 1.6), (600, 69, 40, 1.77)]),
        bank(401, 896, [(182, 56, 28, 2.25), (267, 89, 59, 1.45), (373, 115, 82, 1.23),
                        (362, 194, 69, 0.9), (491, 90, 75, 1.8), (565, 142, 56, 1.2),
                        (627, 87, 47, 1.6), (710, 53, 27, 2.6)]),
        bank(959, 640, [(111, 58, 22, 2.3), (253, 76, 43, 1.25), (345, 59, 31, 2.2),
                        (483, 72, 40, 2)]),
    ], axis=1)
    assert not skyline[:, [0, 767, 768, 1535, 1536, 2431, 2432, -1]].any()
    assert not skyline[[0, -1]].any()
    write_map(path, skyline)


if __name__ == '__main__':
    bake(Path(__file__).resolve().parents[3] / 'src/themes/verdant-hills/assets/verdant-towers.png')
