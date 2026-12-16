"""Bake Vesper's side-lit cumulus and alpine relief. Run with NumPy and SciPy.
Coordinates are azimuth, tangent elevation, then depth away from the viewer.
Only optical data is stored. The moving sky, clouds and water share one shader.
"""
import gzip
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

W = 2048
rng = np.random.default_rng(8325)


def unit(x):
    return np.clip(x, 0, 1)


def noise(shape, freq, order=3):
    grid = rng.standard_normal(freq).astype('f')
    return zoom(grid, np.divide(shape, freq), order=order, mode='grid-wrap', grid_mode=True)


def mountains():
    # Orthographic sections in three receding belts. Horizontal shear gives the
    # foothills long diagonals. Trace front to back so a spur hides its valley.
    h, rows = 288, 384
    image = np.zeros((h, W, 4), dtype='f')
    x = np.linspace(-.9, .9, W, dtype='f')
    z = np.linspace(0, 1, rows, dtype='f')[:, None]
    for layer, peaks in enumerate([
        [.135, .12, .133, .092, .074, .034, .024, .012, .008, -.04, -.04, .01, .022, .048, .06, .124, .143],
        [.10, .142, .115, .169, .091, .059, .037, .058, .042, .07, .096, .061, .016, .025, .04, .061, .129],
        [.196, .172, .193, .166, .128, .093, .16, .089, .063, .105, .128, .097, .082, .05, .097, .114, .148],
    ]):
        shape = (rows, W)
        cap = np.interp(x, np.linspace(-.9, .9, len(peaks)), peaks)
        valley = noise(shape, (4, 24))
        field = .48 + valley * .055 + .2 * np.abs(noise(shape, (5, 33)))
        shear = (z - .65) * (np.sin(x * 13 + layer) * .046 + .06)
        warp = noise(shape, (5, 17)) * 14 + noise(shape, (17, 96)) * 3
        coords = np.array([z * (rows-1) + x * 0, np.arange(W) + shear * W + warp])
        for i in range(6):
            folded = np.abs(noise(shape, (5 << i, 29 << i)))
            field += .117 * (.62 ** i) * (1 - folded)
        field = map_coordinates(field, coords, mode='reflect', order=1)
        terrain = field * cap * (1 - (z - .63)**2 * 2.45) - (.63 - z)**2 * .075
        dz, dx = np.gradient(gaussian_filter(terrain, .64))
        # Face lighting plus the terrain's shadow from a grazing sun.
        nx, nz = -dx * W / 1.8, -dz * rows / .24
        mag = np.sqrt(nx*nx + nz*nz + 1)
        sign = np.where(x < .47, 1., -1.)
        key = unit((nx * sign * .85 + nz * .42 + .28) / mag)
        shadow = np.zeros(shape)
        for i in (3, 8, 17, 37, 72):
            other = np.where(sign > 0, np.roll(terrain, -i, 1), np.roll(terrain, i, 1))
            shadow = np.maximum(shadow, unit((other - terrain) * 1200 / i - .31))
        key *= 1 - .86 * shadow
        # Diffuse skylight on steep faces. The main summits are well above
        # the snow line, but exposed rock still cuts through on the flanks.
        facets = unit((nx * sign * .76 - nz * .18 + .92) / mag)
        snowline = unit((terrain - .053) * 23)
        deposits = unit(.12 + 1.26/mag + .26*facets + noise(shape, (78, 325))*.13)
        snow = snowline * deposits * (.29 + .71*facets)
        key = unit(key * .86 + facets**2 * .17 * snowline)
        j = np.sum(image[:, :, 3] > 0, axis=0)
        for r in range(rows):
            top = np.clip(np.round(terrain[r] * h / .25), 0, h).astype(int)
            while np.any(top > j):
                a = np.where(top > j)[0]
                image[j[a], a, 0] = .12 + .295 * layer + .245*z[r, 0]
                image[j[a], a, 1] = key[r, a]
                image[j[a], a, 2] = snow[r, a] if layer else 0
                image[j[a], a, 3] = 1
                j[a] += 1
        if layer == 0:
            # Firs at the near waterline, disappearing in the central pass.
            for c in range(5, W-5):
                if j[c] < 4 or j[c] > 137 or rng.random() < .35:
                    continue
                height = max(1, int(rng.integers(2, 13) * min(1., (j[c]-4)*.06)))
                for k in range(height):
                    w = round((height-k)*rng.uniform(.09, .26))
                    image[j[c]+k, c-w:c+w+1] = (.18, .06, 0, 1)
    return image


def clouds():
    # Billows with a rising core, successive turrets and a shelf spreading
    # downwind. Turbulent displacements act on the surface, before lighting.
    h, layers = 416, 60
    y, x = np.mgrid[:h, :W].astype('f')
    shape = (h, W)
    spheres = []
    for cx, cy, width, height in [
        (72, 78, 280, 150), (313, 62, 202, 71), (541, 95, 188, 130),
        (839, 69, 173, 47), (1110, 70, 235, 82), (1247, 105, 165, 126),
        (1574, 54, 105, 51), (1744, 83, 163, 67), (1883, 110, 169, 205),
    ]:
        for i in range(18):
            f = rng.uniform(-1, 1)
            scale = rng.uniform(.26, .59)
            px = cx + width * f
            py = cy + (.85-f*f) * height * rng.uniform(.28, 1)
            pz = rng.uniform(16, 43)
            r = height * scale * (1-.5*abs(f))
            spheres.append((px, py, pz, r + width*.11, r*.87, rng.uniform(6, 14)))
            for _ in range(4):
                t = rng.uniform(0, np.pi)
                small = rng.uniform(.13, .46) * r
                spheres.append((px + np.cos(t)*(r+width*.11)*.87, py+np.sin(t)*r*.77,
                                pz+rng.uniform(-4, 4), small*1.1, small, 4.))
    surface = np.full((layers, h, W), -150, dtype='f')
    for px, py, pz, rx, ry, rz in spheres:
        for centre in (px, px-W, px+W):
            left, right = max(0, int(centre-1.6*rx)), min(W, int(centre+1.6*rx))
            if right <= left:
                continue
            sl = np.s_[max(0, int(pz-1.6*rz)):int(pz+1.6*rz), max(0, int(py-1.6*ry)):int(py+1.6*ry), left:right]
            d = ((x[sl[1:]]-centre)/rx)**2 + ((y[sl[1:]]-py)/ry)**2
            dist = d + ((np.arange(layers, dtype='f')[sl[0], None, None]-pz)/rz)**2
            np.maximum(surface[sl], (1-np.sqrt(dist))*ry, out=surface[sl])
    texture = np.zeros(shape, dtype='f')
    for i in range(6):
        texture += noise(shape, (13 << i, 60 << i), order=1 if i>3 else 3) * 5.3 * .66**i
    base = 54 + noise(shape, (3, 14)) * 10
    for i in range(layers):
        ripple = np.roll(texture, (i//2, i), axis=(0, 1))
        v = surface[i] + texture*.81 + ripple*.58
        surface[i] = unit(.5 + v*.11) * unit((y-base + texture*.64)/21) * .215

    # Integrate the shadow of nearer lobes and optical depth along two
    # oblique sunlight paths. Then composite the lit samples front-to-back.
    shadow = np.zeros_like(surface)
    for i in reversed(range(layers-1)):
        shadow[i] = np.roll(shadow[i+1]+surface[i+1], (2, -4), axis=(0, 1))
    sun = np.zeros(shape, dtype='f')
    ambient = np.zeros_like(sun)
    view = np.ones_like(sun)
    opposite = np.zeros_like(sun)
    for i in reversed(range(layers)):
        opposite = np.roll(opposite + surface[i], (5, 3), axis=(0, 1))
        shadow[i] = np.exp(-shadow[i]*1.18)*.74 + np.exp(-opposite*1.25)*.26
    for i in range(layers):
        weight = view * (1-np.exp(-surface[i]))
        ambient += weight * np.exp(-np.cumsum(surface[i, ::-1],axis=0)[::-1]*.082)
        sun += weight * shadow[i]
        view -= weight
    return np.stack((1-view, sun, ambient, np.zeros_like(view)), -1)


if __name__ == '__main__':
    out = Path(__file__).resolve().parents[1] / 'src/themes/vesper-chrysalis/assets/dusk.dat'
    atlas = np.concatenate((clouds(), mountains()))
    data = np.rint(unit(atlas) * 255).astype('u1')
    # Store successive byte differences separately for each channel. Flat
    # cloud interiors and long stretches of sky compress to runs of zeroes.
    planes = data.reshape(-1, 4).T.copy()
    delta = np.diff(planes, axis=1, prepend=np.zeros((4, 1), dtype='u1'))
    out.write_bytes(gzip.compress(delta.tobytes(), compresslevel=6, mtime=0))
    print(out, data.shape, out.stat().st_size)
