"""Parhelion. Bake two sculpted ranges to a relightable horizon and a seamless frost field.

Run with Blender 5 in background, e.g. blender -b --python scripts/blender/parhelion_range.py
No scene objects are needed or changed. The grids are in the dome's angular coordinates.
"""
import base64
from pathlib import Path
import zlib

import bpy
import numpy as np


WIDTH, HEIGHT, DEPTH = 2560, 144, 192
SPAN = 2.4
ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / 'src/playground/effects/parhelion-relief-data.js'


def field(x, y, seed, period=256):
    """Repeatable lattice with cubic interpolation, also used to bend the watershed."""
    values = np.random.default_rng(seed).random((period, period))
    a, b = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - a, y - b
    u, v = u*u*(3-2*u), v*v*(3-2*v)
    row0 = values[b % period, a % period] * (1-u) + values[b % period, (a+1) % period] * u
    row1 = values[(b+1) % period, a % period] * (1-u) + values[(b+1) % period, (a+1) % period] * u
    return row0 * (1-v) + row1 * v


def frost():
    y, x = np.indices((256, 256)) / 256
    u = x + .135 * field(x * 4, y * 4, 225, 4)
    v = y + .09 * field(x * 5, y * 5, 333, 5)
    n = sum((field(u*k, v*k, 138+k, k) - .5) * (.64**i)
            for i, k in enumerate([5, 9, 17, 33, 65, 127, 249]))
    return np.clip(128 + n * 141, 0, 255).astype('u1')


def massif(near):
    # The long axes of the two chains are staggered. Leave saddles under both hounds.
    row, col = np.indices((DEPTH, WIDTH))
    x = (col + .5 - WIDTH/2) * SPAN/WIDTH
    y = row * SPAN/WIDTH
    seed = 41 if near else 91
    bend = (field(x*23, y*23, seed) - .5) * .019 + (field(x*76, y*76, 11) - .5) * .005
    along = x + bend
    cross = y - .12 + .026 * (field(x*11, y*5, seed+1)-.5)
    h = .027 - abs(cross)*.42
    peaks = [(-1, .092), (-.826, .069), (-.708, .103), (-.633, .064), (-.555, .107),
             (-.504, .084), (-.455, .063), (-.32, .068), (-.094, .073), (.19, .053),
             (.33, .064), (.45, .043), (.507, .073), (.582, .091), (.632, .058),
             (.72, .071), (.897, .086), (1.1, .081)]
    for i, (centre, summit) in enumerate(peaks):
        dx = along - centre + (.055 if near else 0)
        dy = cross + .027*np.sin(i*37.)
        shoulder = np.maximum(abs(dx)*(.7+.24*np.cos(i*13.)), abs(dx*.7-dy*.61))
        face = np.maximum(shoulder, abs(.22*dx+dy)*.84)
        h = np.maximum(h, summit - face)
    # Ridged octaves trace eroded couloirs from the aretes down onto the lower slopes.
    q = along + .19 * cross
    for i, k in enumerate((28, 63, 139, 280, 503)):
        ribs = abs(field(q*k, cross*k*.54, seed+i+4)*2-1)
        h += (.34-ribs)*(.021 * .53**i)
    h *= .43 if near else 1.
    h -= (.16 if near else .35) * np.maximum(.09-y, 0)
    h = np.clip(h, -.02, .115)
    # Project actual Blender vertex normals so saddles keep occlusion and faces can
    # change colour independently of depth, even at one texel per distant buttress.
    mesh = bpy.data.meshes.new("Parhelion | foothills" if near else "Parhelion | ice horns")
    try:
        coords = np.stack((x,y,h), axis=-1).astype('f')
        mesh.vertices.add(coords.size//3)
        mesh.vertices.foreach_set('co', coords.ravel())
        base = (row*WIDTH+col)[:-1, :-1]
        quads = (base[..., None] + [0,1,WIDTH+1,WIDTH]).astype('i')
        mesh.loops.add(quads.size)
        mesh.loops.foreach_set('vertex_index', quads.ravel())
        mesh.polygons.add(quads.size//4)
        mesh.polygons.foreach_set('loop_start', np.arange(0,quads.size,4,dtype='i'))
        mesh.update(calc_edges=True)
        normals = np.empty_like(coords)
        mesh.vertices.foreach_get('normal', normals.ravel())
    finally:
        bpy.data.meshes.remove(mesh)
    nx, ny, nz = normals.transpose(2, 0, 1)
    # Sun from behind, seen across each peak. Snow gathers on upward faces.
    sun = np.clip(-np.sign(x)*nx*.9+ny*.31+nz*.34, 0, 1)
    shade = np.zeros_like(h)
    for d in (3, 7, 13, 23, 41, 72):
        up = h[np.minimum(row+d//3, DEPTH-1), col-np.sign(x).astype(int)*d]
        shade = np.maximum(shade, (up-h) * WIDTH/(SPAN*d))
    sun *= np.clip(1.35 - shade*1.5, .08, 1)
    snow = np.clip((nz-.51)*2.1, 0, 1)
    light = np.clip(sun*(.55+.47*snow)+snow*.21+nx*.036, 0, 1)
    # Front to back at each bearing. Zero is sky. Four bits each for depth and light.
    plate = np.zeros((HEIGHT,WIDTH), 'u1')
    limit = np.zeros(WIDTH, int)
    for i in range(DEPTH):
        top = np.maximum(limit, np.rint(h[i]*WIDTH/SPAN).astype(int))
        value = (1 + int(i*6/DEPTH) + (0 if near else 8))*16 + np.rint(light[i]*15).astype('u1')
        for k in range(np.max(top-limit)):
            live = (top-limit) > k
            plate[limit[live]+k, col[i,live]] = value[live]
        limit = top
    return plate, limit.astype('u1')


def bake():
    far, high = massif(False)
    near, low = massif(True)
    relief = np.where(near, near, far)
    data = b''.join(a.tobytes() for a in (high, low, relief, frost()))
    encoded = base64.b64encode(zlib.compress(data, 9)).decode('ascii')
    header = ('// Generated by scripts/blender/parhelion_range.py. Two skylines, relief and frost.\n'
              f'export const WIDTH = {WIDTH};\nexport const HEIGHT = {HEIGHT};\n'
              f'export const SPAN = {SPAN};\n')
    DEST.write_text(header + "export const RELIEF = '" + encoded + "';\n", encoding='ascii', newline='\n')
    return dict(triangles=4*(DEPTH-1)*(WIDTH-1), bytes=len(encoded), highest=int(high.max()))


if __name__ == '__main__':
    print(bake())
