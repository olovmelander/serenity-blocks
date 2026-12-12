"""Broken solar observatory for Sunbraid. Builds only temporary meshes and the exported JS file.

Run in Blender with --background --factory-startup --python scripts/blender/sunbraid_orrery.py
-- --out src/themes/sunbraid. Mesh units are metres, Y up, facing +Z.
"""
import base64
import math
from pathlib import Path
import random
import struct
import sys

import bmesh


def build(out):
    rng = random.Random(4901)
    vertices = bytearray()
    indices = bytearray()

    def solid(bottom, top, material, rotor=0, bevel=0):
        """Extrude two matching outlines, cut the arrises and keep the flat normals."""
        bm = bmesh.new()
        try:
            a = [bm.verts.new(p) for p in bottom]
            b = [bm.verts.new(p) for p in top]
            bm.faces.new(a)
            bm.faces.new(b)
            for i in range(len(a)):
                bm.faces.new([a[i-1], a[i], b[i], b[i-1]])
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            if bevel:
                bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges),
                                offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
            bm.normal_update()
            tone = rng.randint(114, 245)
            # Blender may return bevel faces in a different order each run.
            # Pick the same first corner without changing the winding.
            triangles = []
            for face in bm.faces:
                normal = tuple(round(v*127) for v in face.normal)
                tri = tuple(tuple(round(v*128) for v in vert.co) + normal for vert in face.verts)
                triangles.append(min(tri, tri[1:] + tri[:1], tri[2:] + tri[:2]))
            seen = {}
            for triangle in sorted(triangles):
                for key in triangle:
                    if key not in seen:
                        seen[key] = len(vertices)//12
                        vertices.extend(struct.pack('<hhhbbbBBB', *key, material, rotor, tone))
                    indices.extend(struct.pack('<H', seen[key]))
        finally:
            bm.free()

    def arc(start, end, inside, outside, depth, width, material, rotor=0, bevel=0):
        # A chord of a wheel. Inset its front and back edges into the seats.
        def rim(z):
            return [(r*math.cos(a), r*math.sin(a), z) for a, r in (
                (start, inside), (end, inside), (end, outside), (start, outside))]
        solid(rim(depth-width/2), rim(depth+width/2), material, rotor, bevel)

    def block(x, y, z, w, h, d, material=0, bevel=0.55, rotor=0):
        def loop(offset):
            return [(x+dx*w/2, y+offset, z+dz*d/2) for dx, dz in
                    ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        solid(loop(-h/2), loop(h/2), material, rotor, bevel)

    # Dry joints in the two piers. Each rests in a monolith in the valley plan.
    for side in (-1, 1):
        for i in range(5):
            block(side*(69 + (4-i)*0.45), -88 + i*19, 0, 26-i*2.7, 18.9, 29-i*2.2, 0, 1.15)
        for y in (-76, -36, -14):
            block(side*70, y, 0, 25, 4.5, 28, 1)
        block(side*69, -11, 0, 27, 2.4, 28.5, 2, 0.26)
        block(side*69, -54, 12, 2.2, 70, 5, 3, 0)
        block(side*69, 0, 0, 24, 21, 28, 1, 1.1)

    # A missing course at the top right, exposed rails, and a stair of sheared blocks.
    for i in range(36):
        a = i*math.tau/36
        b = a+math.tau/36
        if i not in (4, 5, 6, 12, 31):
            radius = 77 + rng.uniform(-1.3, 1.4) + (3 if i % 3 == 0 else 0)
            arc(a+0.002, b-0.002, 62, radius, 0, rng.uniform(15, 19), i % 2, bevel=0.7)
            arc(a+0.005, b-0.005, 67, 69, 9.5, 2, 2)
            if i % 3 == 0:
                arc(a+0.048, b-0.048, 63, 81, 11, 3, 2)
                arc(a+0.069, b-0.069, 68, 75, 13, 1.5, 3)
        if i not in (4, 5, 12):
            arc(a, b, 60, 62, 1, 9, 2)
        if i not in (4, 5, 6, 7, 11, 12, 13, 31, 32):
            arc(a, b, 78, 79.5, -1, 3, 2)

    # Three nested hoops on independent pivots. A chip of each star rides the inner hoop.
    for rotor, radius in enumerate((53, 42, 30), 1):
        for i in range(48):
            a = i*math.tau/48
            b = a+math.tau/48
            arc(a, b, radius-1.25, radius+1.25, 0, 3.2, 2, rotor)
            if i % 4 == 0:
                arc(a+0.036, b-0.036, radius-4, radius+2, 1, 3, 3, rotor)
            if i % 16 == 0 and rotor == 3:
                arc(a-0.109, b+0.109, radius-5, radius+5, 0, 8, 4+i//16, rotor, 1.4)
    for side in (-1, 1):
        # The X axle stays still. Its Y trunnion tilts with the outer ring.
        block(side*59, 0, 0, 14, 3, 3, 2, 0)
        block(0, side*47.5, 0, 3, 12, 3, 2, 0, rotor=1)
        # A coaxial drive on the middle ring holds the spinning inner rim.
        block(side*36, 0, 0, 11, 3, 3, 2, 0, rotor=2)
        block(side*30, 0, -3, 7, 5, 3, 2, 0, rotor=2)
        block(0, side*22, 0, 1.4, 17, 1.5, 2, 0, rotor=3)
    # A double-pointed beryl held by the hub.
    def gem(y, radius):
        return [(math.cos(i*math.tau/6)*radius, y, math.sin(i*math.tau/6)*radius) for i in range(6)]
    for s in (-1, 1):
        solid(gem(0, 8.5), gem(16*s, 0.45), 3, 3)
    for i in range(16):
        arc(i*math.tau/16, (i+1)*math.tau/16, 13, 14.5, 0, 1.6, 2, 3)

    def encode(data):
        return base64.b64encode(data).decode('ascii')
    path = Path(out) / 'sunbraid-orrery-model.js'
    path.write_text(
        '// Generated by scripts/blender/sunbraid_orrery.py. Little-endian, 12 bytes per vertex.\n'
        '/* eslint-disable max-len */\n'
        f"export const ORRERY_VERTICES = '{encode(vertices)}';\n"
        f"export const ORRERY_INDICES = '{encode(indices)}';\n", encoding='ascii', newline='\n')
    return {'vertices': len(vertices)//12, 'triangles': len(indices)//6, 'bytes': path.stat().st_size}


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    print(build(args[args.index('--out')+1]))
