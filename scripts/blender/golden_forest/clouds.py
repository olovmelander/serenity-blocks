"""Directional cloud lighting for the Golden Forest sky, baked in Blender.

Run golden_forest_assets.py with --only clouds to rebuild the map and its manifest.
The texture is linear RGB. R is extinction, G is the light arriving through the
bank from the low sun, B is skylight. Both light terms are premultiplied by
extinction. The game supplies the hour, exposure and moving turbulence.
"""
import math

import bpy
import numpy as np

WIDTH, HEIGHT, DEPTH = 2048, 320, 112
# Centre along the horizon, half-width, tower height and lean. An opening above the
# island frames the sun. Leave both ends empty for wrapping.
BANKS = (
    (226, 145, 88, -31), (458, 119, 152, 35), (585, 65, 65, -12),
    (770, 46, 63, 6), (805, 109, 163, -19), (1345, 147, 195, 4),
    (1458, 74, 115, 10), (1524, 67, 73, 16), (1634, 115, 137, -25),
    (1792, 176, 223, -34), (1922, 66, 89, -13),
)


def sculpt(rng):
    # Join ellipsoids in 3D. A row of flat lobes supports the rising air.
    # Smaller turrets lean off each shoulder, with separate lobes toward the eye.
    shape = np.full((DEPTH, HEIGHT, WIDTH), -48, np.float32)

    def puff(x, y, z, rx, ry, rz, order):
        def bounds(pos, radius, size):
            return slice(max(0, int(pos - radius * 1.3 - 10)), min(size, math.ceil(pos + radius * 1.3 + 10)))

        box = bounds(z, rz, DEPTH), bounds(y, ry, HEIGHT), bounds(x, rx, WIDTH)
        if any(s.stop <= s.start for s in box):
            return
        dz, dy, dx = [((np.arange(s.start, s.stop, dtype=np.float32) - c) / r) ** 2
                      for s, c, r in zip(box, (z, y, x), (rz, ry, rx))]
        d = (1 - np.sqrt(dx + dy[:, None] + dz[:, None, None])) * max(12, min(rx, ry))
        here = shape[box]
        # Melt the seams without filling the saddles between heads.
        k = min(6, rx * 0.14)
        blend = np.maximum(0, k - np.abs(here - d))
        here[:] = np.maximum(here, d) + blend * blend / (4 * k)
        if order:
            for a in rng.uniform(-0.36, 3.5, 9 if order == 2 else 5):
                f = rng.uniform(-1, 0.7)
                side = math.cos(f) * rng.uniform(0.7, 0.98)
                child = min(rx, ry) * rng.uniform(0.25, 0.51)
                puff(x + math.cos(a) * rx * side, y + math.sin(a) * ry * side,
                     z + math.sin(f) * rz, child * rng.uniform(0.9, 1.38), child,
                     min(child * 0.87, rz * 0.64), order - 1)

    for x, w, h, lean in BANKS:
        z = rng.uniform(45, 70)
        for t in np.linspace(-0.93, 0.93, 10):
            y = 33 + 12 * (1 - t * t)
            puff(x + t * w, y + rng.uniform(-6, 6), z + rng.uniform(-14, 14),
                 w * rng.uniform(0.11, 0.29), rng.uniform(9, 18), rng.uniform(16, 29), 1)
        for t, rise in ((-0.62, 0.38), (0.53, 0.52), (-0.34, 0.79), (0.11, 1)):
            radius = min(h * rise * 0.62, w * 0.32)
            xp = x + w * t + lean * rise
            yp = 42 + (h - 42) * rise
            puff(xp, yp - radius * 0.65, z, radius * 1.12, radius, 31, 2)
            puff(xp - 0.1 * w, yp * 0.6, z - 20, w * 0.23, yp * 0.31, 22, 2)
    # Billows rolling out of the near faces catch light down in the shade.
    for x, w, h, lean in BANKS:
        for i in range(13):
            rise = rng.uniform(0.21, 0.83)
            spread = (1 - rise * 0.7) * w
            px = x + lean * rise + rng.uniform(-0.74, 0.77) * spread
            radius = rng.uniform(0.08, 0.2) * w
            puff(px, 26 + rise * (h - 22), rng.uniform(14, 34),
                 radius * 1.24, radius, radius * 0.79, 1)
    # A few shoulders rise above the main bank. Wind tears thin shelves
    # away from its base, leaving lanes of warm air between groups.
    shoulders = (
        (834, 88, 24, 58, 28), (845, 116, 41, 38, 33),
        (1239, 112, 47, 46, 35), (1284, 143, 37, 39, 39),
        (1329, 189, 69, 47, 39), (1390, 157, 33, 38, 36),
        (1480, 94, 50, 38, 21), (482, 134, 45, 44, 37),
    )
    for x, y, z, w, h in shoulders:
        puff(x, y, z, w, h, h * 0.63, 2)
    for x in (74, 348, 617, 760, 846, 994, 1298, 1380, 1532, 1852, 1910):
        y = rng.uniform(62, 115)
        puff(x, y, 42, rng.uniform(16, 45), rng.uniform(5, 12), 9, 1)
    # Keep a deeper, darker body under the biggest towers.
    for x, w, h, lean in BANKS:
        if h > 90:
            puff(x + 0.3 * lean, 58, 52, w * 0.6, 32, 24, 1)
    puff(1339, 86, 28, 62, 49, 21, 2)
    puff(1390, 121, 21, 34, 30, 21, 2)
    puff(790, 131, 35, 29, 30, 22, 2)
    puff(1154, 75, 42, 89, 42, 24, 2)
    puff(1123, 104, 54, 48, 36, 24, 2)
    puff(1110, 52, 35, 97, 21, 19, 2)
    puff(1046, 69, 34, 41, 23, 23, 2)
    puff(1366, 185, 26, 29, 34, 25, 2)
    # A lit crown above the ridge, just clear of the queue at the opening hour.
    puff(1302, 184, 37, 45, 37, 28, 2)
    puff(1301, 217, 46, 31, 28, 20, 2)
    puff(1351, 204, 67, 32, 33, 25, 2)
    puff(1261, 163, 26, 34, 33, 28, 2)
    return shape


def lattice(rng, size):
    # Smooth interpolation in x and y. Interpolate between two planes as we
    # walk through the volume to keep temporary allocations small.
    def axis(n):
        pos = np.arange(n, dtype=np.float32) / size
        i = pos.astype(np.int32)
        t = pos - i.astype(np.float32)
        return i, t * t * (3 - 2 * t)

    ix, tx = axis(WIDTH)
    iy, ty = axis(HEIGHT)
    while True:
        cells = rng.standard_normal((iy[-1] + 2, ix[-1] + 2), dtype=np.float32)
        rows = cells[:, ix] * (1 - tx) + cells[:, ix + 1] * tx
        yield rows[iy] * (1 - ty[:, None]) + rows[iy + 1] * ty[:, None]


def erode(shape, rng):
    for size, amplitude in ((41, 5.2), (23, 3.6), (11, 2.6), (5, 1.6), (2, 1.12)):
        planes = lattice(rng, size)
        back = next(planes)
        for z, slab in enumerate(shape):
            if z % size == 0:
                front, back = back, next(planes)
            t = (z % size) / size
            t = t * t * (3 - 2 * t)
            noise = front * (1 - t) + back * t
            slab += amplitude * (noise - 0.49 * np.abs(noise) + 0.34)
    y = np.arange(HEIGHT, dtype=np.float32)
    floor = np.clip((y - 10) / 22, 0, 1) * np.clip((HEIGHT - y - 10) / 25, 0, 1)
    for slab in shape:
        slab[:] = np.clip((slab + 2.9) * 0.087, 0, 1) * floor[:, None] * 0.154


def scatter(density):
    # Sweep through the bank from its back, where the sun is. Each voxel
    # receives the light transmitted by its neighbours along the beam and a
    # wider, softer contribution from the sky. Integrate toward the viewer.
    result = np.zeros((HEIGHT, WIDTH, 3), np.float32)
    beam = np.ones((HEIGHT, WIDTH), np.float32)
    skylight = np.empty_like(density)
    front = beam.copy()
    for i, slab in enumerate(density):
        above = np.roll(front, -2, axis=0)
        front = (above * 0.55 + np.roll(above, 1, axis=1) * 0.45) * np.exp(-0.61 * slab)
        skylight[i] = front
    for slab, sky in zip(density[::-1], skylight[::-1]):
        side = np.roll(beam, 2, axis=1)
        beam = np.roll(beam, 1, axis=1) * 0.35 + side * 0.65
        beam[:-1] = beam[:-1] * 0.9 + beam[1:] * 0.1
        sky = sky * 0.31 + 0.69 * np.exp(-0.33 * np.cumsum(slab[::-1], axis=0)[::-1])
        direct = np.sqrt(beam) * np.exp(-slab * 0.5)
        beam *= np.exp(-1.56 * slab)
        through = np.exp(-slab)
        result *= through[:, :, None]
        result[:, :, 0] += 1 - through
        result[:, :, 1] += (1 - through) * direct
        result[:, :, 2] += (1 - through) * sky
    return result


def bake(destination):
    rng = np.random.default_rng(8149)
    field = sculpt(rng)
    erode(field, np.random.default_rng(3283))
    channels = scatter(field)
    image = bpy.data.images.new('Golden Forest cloud transport', WIDTH, HEIGHT, alpha=False, float_buffer=False)
    try:
        image.colorspace_settings.name = 'Non-Color'
        pixels = np.ones((HEIGHT, WIDTH, 4), dtype=np.float32)
        pixels[:, :, :3] = channels
        image.pixels.foreach_set(pixels.ravel())
        image.file_format = 'PNG'
        image.filepath_raw = str(destination)
        image.save()
    finally:
        bpy.data.images.remove(image)
