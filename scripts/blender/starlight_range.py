"""Blender 5, run in the scripting workspace or with --background --python.
Project a relief model onto the same angular grid the lake reflects. No scene edits.
R = coverage, G = aerial perspective, B = lit rock and snow, all linear.
"""
import math
from pathlib import Path
import struct
import zlib

import bpy
import numpy as np
from mathutils import noise

WIDTH, HEIGHT = 4096, 320
SPAN, TOP = 2.56, 0.2
SCALE = WIDTH / SPAN


def field(x, y, freq, seed):
    """Sample Blender gradient noise on a lattice, interpolate to the relief grid."""
    u = (x - x.min()) * freq
    v = (y - y.min()) * freq
    nx, ny = math.ceil(u.max()) + 2, math.ceil(v.max()) + 2
    table = np.array([[noise.noise((i * .64, j * .64, seed), noise_basis='PERLIN_NEW')
                       for i in range(nx)] for j in range(ny)])
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    a, b = a*a*(3-2*a), b*b*(3-2*b)
    return ((1-a)*table[j, i] + a*table[j, i+1])*(1-b) + ((1-a)*table[j+1, i] + a*table[j+1, i+1])*b


def relief(x, y, seed, peaks):
    # Glacial cirques cut by spurs that run obliquely down towards the lake.
    warp = field(x, y, 18, seed) * .028 + field(x, y, 57, seed + 1) * .007
    z = np.full_like(warp, -.02)
    for az, alt, back, width, lean in peaks:
        along = y - back
        across = x - az + warp + lean * along
        ridge = alt - np.sqrt((across * width)**2 + (along * .85)**2)
        z = np.maximum(z, ridge)
    ribs = field(x + warp*.44 + y*.32, y*.51, 49, seed + 2)
    z -= abs(ribs)*.048
    z += field(x, y, 96, seed + 4)*.009 + field(x, y, 185, seed + 5)*.005
    z += field(x, y, 350, seed + 6)*.0023
    return z


def light(x, y, z):
    """Use Blender's area-weighted normals on the triangulated slopes."""
    count = z.size
    vertices = np.stack(np.broadcast_arrays(x, y, z), axis=-1).astype('f')
    rows = np.arange(count, dtype='i').reshape(z.shape)[:-1, :-1].ravel()
    faces = rows[:, None] + np.array([0, 1, WIDTH + 1, 0, WIDTH + 1, WIDTH], dtype='i')
    mesh = bpy.data.meshes.new("Starlight cirques")
    try:
        mesh.vertices.add(count)
        mesh.vertices.foreach_set('co', vertices.ravel())
        mesh.loops.add(faces.size)
        mesh.loops.foreach_set('vertex_index', faces.ravel())
        mesh.polygons.add(faces.size // 3)
        mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, 3, dtype='i'))
        mesh.update(calc_edges=True)
        normals = np.empty_like(vertices)
        mesh.vertices.foreach_get('normal', normals.ravel())
    finally:
        bpy.data.meshes.remove(mesh)
    nx, ny, nz = np.moveaxis(normals, -1, 0)
    sun = np.clip(-.87*nx - .16*ny + .46*nz, 0, 1)
    snow = np.clip((nz + z*3.1 - .81)*4.3, 0, 1)
    return (.18 + .82*snow) * (.13 + .87*sun**1.5)


def project(image, x, seed, peaks, depth):
    # Separate the visible triangles from the backs of the ranges, at constant azimuth.
    y = np.linspace(-.14, .14, 215)[:, None]
    z = relief(x, y, seed, peaks)
    albedo = light(x, y, z)
    top = np.zeros(WIDTH, int)
    for j in range(len(y)):
        edge = np.clip(np.rint(z[j]*SCALE), 0, HEIGHT).astype(int)
        for k in range(max(0, np.max(edge - top))):
            i = np.where(edge > top + k)[0]
            p = top[i] + k
            image[p, i, 0] = 1
            image[p, i, 1] = depth - .17*z[j, i] + .66*y[j] + albedo[j, i]*.1
            image[p, i, 2] = albedo[j, i] * np.clip((z[j, i]-.035)*14, .1, 1)
        top = np.maximum(top, edge)


def forest(image, x, rng, profile, height, air):
    # Each headland gets a solid undulating foot, distant spires and a ragged front rank.
    centre = np.interp(x, *zip(*profile))
    land = np.maximum(.001, centre + .003*np.sin(x*64) + .002*np.sin(x*119+3))
    edge = land*SCALE
    for i in range(WIDTH):
        if rng.random() < .58:
            h = height*SCALE * (.15 + rng.random()**2) * (.7 + .28*math.sin(i*.039))
            w = max(1, int(h*.17))
            lo, hi = max(0, i-w), min(WIDTH, i+w+1)
            slope = abs(np.arange(lo, hi)-i)/(w+.4)
            tree = land[i]*SCALE + h*(1-slope*(1.1 + rng.random(hi-lo)*.32))
            edge[lo:hi] = np.maximum(edge[lo:hi], tree)
    inside = np.arange(HEIGHT)[:, None] < edge
    image[inside] = (1, air, 0)


def bake(path):
    x = (np.arange(WIDTH)+.5)/SCALE - SPAN/2
    result = np.zeros((HEIGHT, WIDTH, 3))
    rng = np.random.default_rng(411)
    peaks = [(a, rng.uniform(.066, .112), rng.uniform(-.03,.03), .87, .3)
             for a in np.arange(-1.3, 1.4, .061)]
    # Let the far ridge fall away under the galactic core.
    peaks = [(a, h * (.52 if -.62 < a < .08 else .93), b, w, l) for a, h, b, w, l in peaks]
    project(result, x, 12, peaks, .81)
    project(result, x, 35, [
        (-.96,.144,.02,.91,-.33),(-.78,.11,.015,.88,.4),(-.632,.075,.01,.64,.18),
        (-.493,.088,0,.79,-.3),(-.448,.069,-.014,.64,.16),(-.392,.056,.01,.7,.25),
        (-.24,.046,0,.65,-.46),(-.192,.054,.011,.69,.35),(.042,.047,.02,.88,.35),
        (.175,.09,.0,.56,-.38),(.23,.083,-.02,.71,.26),(.319,.125,.02,.97,-.21),
        (.397,.102,-.012,.73,.11),(.462,.137,.01,.9,.35),(.51,.164,.022,1.12,-.28),
        (.556,.136,.01,.84,-.43),(.623,.094,0,1.05,.15),(.714,.151,.02,.93,-.35),
        (.846,.12,.02,.85,.39),(.96,.155,.03,.77,.25),(1.19,.126,0,.91,-.38)
    ], .48)
    forest(result, x, rng, [(-1,.068),(-.68,.068),(-.53,.036),(-.46,.047),(-.31,.02),
           (-.22,.037),(-.105,.014),(.03,.04),(.16,.047),(.288,.038),(.366,.05),
           (.48,.025),(.54,.034),(.69,.06),(.87,.037)], .006, .28)
    forest(result, x, rng, [(-1,.06),(-.69,.053),(-.59,.015),(-.493,.026),(-.378,.012),
           (-.34,.005),(-.26,.011),(-.16,.007),(.02,.015),(.145,.012),(.235,.024),
           (.367,.011),(.445,.008),(.516,.013),(.637,.031),(.79,.027)], .014, .12)
    forest(result, x, rng, [(-1,.037),(-.69,.016),(-.58,.001),(-.415,-.002),(-.36,.006),
           (-.265,-.002),(-.075,.006),(.12,-.003),(.291,.006),(.395,-.003),(.537,.001),
           (.614,.009),(.68,.044),(.83,.053)], .021, .025)
    # Write a profile-free RGB data PNG. Zenith at the top, no alpha premultiplication.
    def chunk(tag, data):
        return struct.pack('>I',len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag+data))
    scan = np.round(np.clip(result[::-1], 0, 1)*255).astype('u1')
    rows = b''.join(b'\x00' + row.tobytes() for row in scan)
    header = struct.pack('>2I5B', WIDTH, HEIGHT, 8, 2, 0, 0, 0)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',header)
                     + chunk(b'IDAT',zlib.compress(rows,9)) + chunk(b'IEND',b''))


if __name__ == '__main__':
    bake(Path(__file__).resolve().parents[2] / 'src/themes/starlight/assets/starlight-range.png')
