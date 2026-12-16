"""Nimbus Veil. Sculpt six overlapping convective clouds as OpenVDB distance fields.

Run in background Blender 5.3 with --python scripts/blender/nimbus_veil_clouds.py
from the repository root, then run scripts/nimbus-veil-scattering.py with NumPy and SciPy.
Only temporary grids go to .playground-shots, no scene or user data is changed.
"""

from pathlib import Path
import math
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'odyssey' / 'clouds'))
from field import grid, redistance, union

OUT = HERE.parents[1] / '.playground-shots' / 'nimbus' / 'fields'
OUT.mkdir(exist_ok=True, parents=True)

# x, altitude, depth toward camera, radius. The missing mass between two
# updrafts matters as much as the silhouette. Build on a 100-unit square.
HEADS = [
    # Thunderhead, a high column with a partially detached lower turret.
    [(-17, 16, 0, 15), (3, 18, 5, 22), (26, 13, -2, 10), (14, 33, -8, 15),
     (-11, 34, 7, 14), (3, 42, 2, 15), (7, 57, -1, 16), (-3, 63, 6, 11),
     (9, 70, 0, 13), (13, 79, -4, 8), (-14, 48, 1, 7), (-23, 33, -6, 9)],
    # Two competing thermals, one already breaking apart.
    [(-21, 21, 2, 14), (4, 18, 3, 18), (18, 25, -5, 16), (-8, 33, -7, 16),
     (-16, 51, -3, 13), (-21, 63, 2, 9), (0, 47, 7, 11), (19, 39, 3, 10),
     (16, 50, 0, 7), (-3, 65, -7, 10), (-11, 77, -1, 10)],
    # High spreading crown in shear.
    [(-23, 16, 3, 13), (-4, 17, -4, 19), (20, 15, 5, 14), (5, 35, 0, 17),
     (-6, 50, 0, 14), (11, 49, 5, 12), (-13, 64, -6, 16), (4, 64, 5, 14),
     (24, 57, 0, 11), (30, 65, -4, 7), (-23, 75, -2, 9)],
    # A long bank with a stepped outline.
    [(-31, 16, 1, 10), (-20, 22, -6, 13), (-11, 31, 4, 13), (-4, 43, -1, 12),
     (6, 28, -2, 15), (20, 22, 6, 12), (31, 14, -5, 10), (26, 32, -6, 7)],
    # A young, narrow spire.
    [(-19, 17, -1, 10), (1, 16, 0, 17), (19, 15, 6, 10), (-1, 32, 0, 14),
     (10, 39, 6, 9), (-7, 45, -1, 10), (-11, 59, -4, 9), (-5, 67, 1, 7),
     (-12, 72, -3, 6), (-16, 79, 0, 4), (19, 25, 0, 7)],
    # Small puffs that can swell in front of a larger mass.
    [(-30, 13, 2, 9), (-21, 21, -2, 9), (-8, 16, 4, 13), (13, 22, -3, 17),
     (18, 34, -1, 9), (27, 21, 3, 9), (32, 15, -2, 8), (-9, 31, 0, 8)],
]


def sculpt(index, masses):
    rng = np.random.default_rng(1337 + index)
    balls = []

    def bud(x, y, z, radius, generation):
        balls.append(((x, y, z), radius))
        if radius < 2.2 or generation >= 3:
            return
        count = (15, 10, 6)[generation]
        phase = rng.uniform(-math.pi, math.pi)
        for k in range(count):
            angle = phase + 2.4 * k + rng.normal(0, .22)
            dy = rng.uniform(-.7, 1)
            dr = math.sqrt(1 - dy * dy)
            r = radius * rng.uniform(.22, .52)
            reach = radius * rng.uniform(.64, 1.02)
            bx = x + math.cos(angle) * dr * reach
            by = y + dy * reach
            bz = z + math.sin(angle) * dr * reach
            if abs(bx) + r < 46 and by + r < 94 and abs(bz) + r < 35:
                bud(bx, by, bz, r, generation + 1)

    for mass in masses:
        bud(*mass, 0)
    voxel = 100 / 192
    x, y, z, _ = grid((100, 100, 75), voxel)
    shape = union(x, y, z, balls, .35)
    # A level set makes the later turbulent displacement in metres the
    # same size on a joined shoulder as on an isolated small lobe.
    field = redistance(shape, voxel, 5.5)
    np.save(OUT / f'{index}.npy', field.astype(np.float16))
    return len(balls)


def main():
    return [sculpt(i, masses) for i, masses in enumerate(HEADS)]


if __name__ == '__main__':
    print(main())
