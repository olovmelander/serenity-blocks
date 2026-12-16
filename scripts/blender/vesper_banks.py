"""Waterline outcrops for Vesper. Run in Blender with OUTPUT set to the destination JSON.
Detached BMesh only, safe in a working scene. Units are metres. Blender Z is game Y.
"""
import bmesh
import json
import math
from mathutils import Vector
from random import Random
from pathlib import Path


def build():
    rng = Random(83141)
    pick = rng.uniform
    mesh = bmesh.new()
    mineral = mesh.verts.layers.int.new('mineral')

    def ledge(x, y, base, size, height, kind):
        # Break a compressed icosphere along bedding planes. The upper faces
        # of each ledge catch spray, the underside stays fractured and dark.
        scale = Vector((size, size * pick(.56, 1.24), height))
        angle = pick(-.22, .22)
        for v in bmesh.ops.create_icosphere(mesh, subdivisions=1, radius=1)['verts']:
            p = v.co * pick(.77, 1.21)
            p.z = min(p.z, .54) + angle*p.x
            v.co = Vector((x, y, base)) + Vector([p[i]*scale[i] for i in range(3)])
            v[mineral] = kind
        return base + height*.46

    def point(x, y, z, height, tilt, kind):
        a = pick(0, math.tau)
        axis = Vector((math.cos(a)*tilt, math.sin(a)*tilt, 1)).normalized()
        end = Vector((x, y, z)) + axis*height
        spin = axis.to_track_quat('Z', 'Y')
        radius = height*pick(.095, .19)
        rings = []
        for off in (-.18, .66):
            ring = []
            for j in range(5):
                th = a + j*math.tau/5
                q = Vector((radius*math.cos(th), radius*math.sin(th), height*(off+pick(-.06,.06))))
                ring.append(mesh.verts.new(Vector((x, y, z))+spin@q))
            rings.append(ring)
        tip = mesh.verts.new(end)
        lo, hi = rings
        for j in range(5):
            mesh.faces.new([lo[j-1], lo[j], hi[j], hi[j-1]])
            mesh.faces.new([hi[j-1], hi[j], tip])
        for v in lo+hi+[tip]:
            v[mineral] = kind

    for side in (-1, 1):
        for i in range(27):
            x = pick(43, 69)
            size = pick(2.6, 6.3)
            y = pick(85, 100)
            h = (.48 + .52*min(1, (x-42)/12)) * size
            ledge(side*x, y, -.21, size, h, int(i % 3 == 1))
        for i in range(52):
            x = pick(37, 62)
            y = pick(80, 90) if x > 43 else pick(89, 105)
            size = pick(.65, 3.2)
            z = ledge(side*x, y, -.18, size, size*.64, int(i % 4 == 0))
            if i % 3:
                for j in range(4):
                    point(side*x + pick(-.5, .5), y, z*.74, size * pick(.38, 1.76),
                          pick(.12, 1.4), rng.choice([2, 2, 3, 4]))
    bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
    mesh.verts.index_update()
    mesh.normal_update()
    data = {'vertices': [], 'faces': []}
    for v in mesh.verts:
        data['vertices'].extend([round(c*100) for c in (v.co.x, v.co.z, -v.co.y)] + [v[mineral]])
    for face in mesh.faces:
        data['faces'].extend(v.index for v in face.verts)
    mesh.free()
    return data


if __name__ == '__main__':
    data = build()
    Path(OUTPUT).write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')
    result = {'verts': len(data['vertices'])//4, 'triangles': len(data['faces'])//3}
