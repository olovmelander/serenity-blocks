"""Bake the Nimbus Veil scattering coefficients. Needs NumPy, SciPy and the
temporary grids from scripts/blender/nimbus_veil_clouds.py. No RGB artwork.
"""

import gzip
from pathlib import Path
import numpy as np
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ROOT / '.playground-shots/nimbus/fields'
DEST = ROOT / 'src/themes/nimbus-veil' / 'nimbus-veil-clouds.dat'


def ramp(x):
    v = np.clip(x, 0, 1)
    return v * v * (3 - 2 * v)


def quantize(*values):
    return np.clip(np.stack(values, axis=-1) * 255 + .5, 0, 255).astype('u1')


def sample(field, coords, wrap=True):
    return ndi.map_coordinates(field, coords, order=1, mode='grid-wrap' if wrap else 'nearest')


def noise(shape, freq, seed):
    lattice = np.random.default_rng(seed).standard_normal(freq, dtype='f')
    grid = np.indices(shape, dtype='f')
    for axis, n in enumerate(freq):
        grid[axis] *= n / shape[axis]
    return ndi.map_coordinates(lattice, grid, order=3, mode='grid-wrap')


def lightpath(rho, dx, dy):
    # March parallel sun rays from the far face toward the viewer. A little
    # diffusion at each step widens the penumbra inside deep water droplets.
    path = np.zeros_like(rho)
    for k in range(1, len(rho)):
        path[k] = ndi.shift(path[k - 1] + rho[k - 1], (-dy, dx), order=1, mode='constant')
    return path + rho * .45


def project(index):
    cache = FIELDS / f'light-{index}.npy'
    if cache.exists() and cache.stat().st_mtime > max(
            (FIELDS / f'{index}.npy').stat().st_mtime, Path(__file__).stat().st_mtime):
        return np.load(cache)
    field = np.load(FIELDS / f'{index}.npy').astype('f')
    # Sub-voxel erosion from turbulent eddies at the skin. The base is
    # less dense and the wind shears it more strongly than the crown.
    n = 512
    depth = 104
    rho = np.empty((depth, n, n), dtype='f')
    y, x = np.indices((n, n), dtype='f') / n
    rng = np.random.default_rng(42 + index)
    lattice = rng.standard_normal((96, 96, 96), dtype='f')
    skirt = 1 - ramp((y - .07) / .31)
    for k in range(depth):
        z = np.full_like(x, k / depth * .75)
        def eddy(freq, offset):
            return sample(lattice, (x * freq + offset, y * freq, z * freq))
        dx = (eddy(7, 0) * 2.8 + eddy(18, 19) * 1.25) * (1 + skirt)
        dy = eddy(8, 39) * 2.6 + eddy(22, 54) * 1.25
        sdf = sample(field, (x * 192 + dx, y * 192 + dy, z * 192), False)
        tooth = eddy(41, 5) * .75 + eddy(85, 23) * .42 + eddy(176, 63) * .23
        sdf += tooth * (1 + skirt)
        envelope = ramp((y - .012) / .14) * ramp((.495 - abs(x - .5)) * 30)
        rho[k] = ramp((1.08 - sdf) / (1.84 + skirt * 3.2)) * envelope * (.62 - skirt * .45)
    # Integrate radiance looking through the cloud. The coefficients are
    # unassociated, so the GPU can relight a thin edge before it composites.
    tau = np.cumsum(rho[::-1], axis=0)[::-1]
    trans = np.exp(-tau[0])
    weight = np.exp(rho - tau) * (1 - np.exp(-rho)) / np.maximum(1 - trans, 1e-5)
    del tau
    sky = np.cumsum(rho[:, ::-1, :], axis=1)[:, ::-1, :] * (depth / (.75 * n))
    fill = np.sum(weight * np.exp(-sky * .41), axis=0)
    del sky
    def scatter(dx, dy):
        path = lightpath(rho, dx * .75 * n / depth, dy * .75 * n / depth)
        direct = np.sum(weight * np.exp(-path), axis=0)
        loose = np.sum(weight * np.exp(-path * .18), axis=0)
        # Diffuse, long-path return, kept inside the volume.
        broad = ndi.gaussian_filter(loose * (1 - trans), 6.5)
        return np.sqrt(np.clip(.56 * direct + .32 * loose + .12 * broad, 0, 1))
    result = quantize(scatter(.65, .12), scatter(.78, .54), np.sqrt(fill), 1 - trans)
    np.save(cache, result)
    print('scattering', index, flush=True)
    return result


def sea():
    # A periodic volume 160 x 160 x 26.667 world units. Its top is free,
    # its foot becomes optically thick. Wind, updrafts and weather offset
    # its samples at runtime. Height is the third texture coordinate.
    shape = (32, 192, 192)
    y, z, x = np.indices(shape, dtype='f')
    def wind(f, s):
        return noise(shape, (max(2, f // 6), f, f), s)
    roll = wind(4, 8) * 2.4 + wind(8, 91) * 1.6
    def axis(p, seed):
        return p + wind(9, seed) * 2.5 + wind(23, seed + 1) * .88 + wind(47, seed + 2) * .43
    wx, wz, wy = axis(x, 21), axis(z, 29), axis(y, 41) * .43 + y * .57
    rng = np.random.default_rng(982)
    def cells(n):
        sites = np.zeros(shape, dtype=bool)
        sites[rng.integers(32, size=n), rng.integers(192, size=n), rng.integers(192, size=n)] = True
        pad = (15, 20, 20)
        d = ndi.distance_transform_edt(~np.pad(sites, [(k, k) for k in pad], mode='wrap'))
        return sample(d[15:-15, 20:-20, 20:-20].astype('f'), (wy, wz, wx))
    density = (20 + roll - wy - cells(240) * .75 - cells(1960) * .72 - cells(13500) * .46
               + wind(57, 14) * .52 + wind(106, 23) * .32)
    rho = ramp((density + 2.5) / 5.2) * ramp((31 - y) / 6)
    rho = np.maximum(rho, ramp((7 - y) / 6))
    def light(slope):
        path = np.zeros(shape, dtype='f')
        for k in range(1, 60):
            path += sample(rho, (np.minimum(31, y + k * slope), z - k, x))
        return .72 * np.exp(-path * .363) + .28 * np.exp(-path * .097)
    sky = np.exp(-np.cumsum(rho[::-1], axis=0)[::-1] * .18)
    return quantize(rho, light(.125), light(.41), sky)


def wisps():
    def layer(seed, freq, decay):
        n = sum(noise((512, 512), (freq << k, freq << k), seed + k) * decay ** k
                for k in range(6))
        return .5 + n * .18 / np.std(n)
    return quantize(layer(52, 4, .55), layer(112, 6, .59), layer(258, 12, .68), layer(86, 8, .77))


if __name__ == '__main__':
    atlas = np.concatenate([np.concatenate([project(3 * j + i) for i in range(3)], axis=1)
                            for j in range(2)])
    payload = b''.join(field.tobytes() for field in [atlas, sea(), wisps()])
    DEST.parent.mkdir(exist_ok=True, parents=True)
    DEST.write_bytes(gzip.compress(payload, compresslevel=7, mtime=0))
    print(DEST, len(payload), DEST.stat().st_size)
