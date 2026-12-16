"""Blender 5 • jointed basalt at the foot of the Odyssey shaft.

blender --background --factory-startup --python scripts/blender/odyssey/core_basalt.py
An optional -- file.blend saves the modelling scene. Each pillar grows in sections:
tilted cooling joints meet along broken bevels, with spalled blocks at the waterline.
"""
import math
from pathlib import Path
from random import Random
import sys

import bmesh
import bpy


def make_stacks():
    rng = Random(52308)
    rand = rng.uniform
    rock = bmesh.new()

    def pipe(x, y, radius, height, count, lean_x, lean_y):
        sides = rng.choice([5, 6, 6, 7])
        phase = rand(0, math.tau)
        outline = []
        for i in range(sides):
            a = phase + math.tau * (i + rand(-.14, .14)) / sides
            r = rand(.82, 1.18) * radius
            outline.append((r * math.cos(a), r * math.sin(a)))

        # Adjacent slabs share their sloping break plane. Bevel the two lips
        # independently so their seam closes at one end and opens at the other.
        def joint(z):
            dx, dy = rand(-.56, .56), rand(-.45, .45)
            return [z + dx*u + dy*v + rand(-.1, .1)*radius for u, v in outline]

        floor = joint(-.46)
        for k in range(count):
            top = k == count - 1
            ceiling = joint(height if top else height*(k + rand(.79, 1.19))/count)
            width = rand(.88, 1.1) * (1 - .34*k / count)
            offset = rand(-.06, .06) * radius
            rings = []
            for side, bevel in [(0, True), (0, False), (1, False), (1, True)]:
                ring = []
                for i, (u, v) in enumerate(outline):
                    z = ceiling[i] if side else floor[i]
                    if bevel:
                        w = width * (rand(.38, .82) if top and side else rand(.68, .94))
                        cut = -.012
                    else:
                        w = width * rand(.88, 1.07)
                        cut = rand(.14, .48) if top and side else rand(.06, .26)
                    z += (1 - 2*side) * cut * radius
                    ring.append(rock.verts.new((x + offset + u*w + lean_x*z,
                                                y + v*w + lean_y*z, z)))
                rings.append(ring)
            for a, b in zip(rings, rings[1:]):
                for i in range(sides):
                    rock.faces.new((a[i-1], a[i], b[i], b[i-1]))
            rock.faces.new(rings[0][::-1])
            rock.faces.new(rings[-1])
            floor = ceiling

    pipe(0, 0, .54, 8, 6, .019, -.027)
    for i, h in enumerate([4.3, 5.2, 6.9, 3.6, 2.9, 5.5, 6.4, 4.7]):
        a = i * math.tau / 8 + rand(-.1, .1)
        cx, cy = math.cos(a), math.sin(a)
        pipe(cx*.56, cy*.56, rand(.265, .365), h, round(h*.84), .022*cx, .018*cy)
    for i in range(19):
        a = i * math.tau / 19
        cx, cy = math.cos(a), math.sin(a)
        h = rand(.35, 1.24) + 1.7 * max(0, math.cos(a*3.0))
        pipe(cx*.88, cy*.88, rand(.16, .315), h, 2 if h > 1.75 else 1, cx*.14/h, cy*.14/h)

    bmesh.ops.triangulate(rock, faces=list(rock.faces), quad_method='BEAUTY')
    bmesh.ops.recalc_face_normals(rock, faces=list(rock.faces))
    mesh = bpy.data.meshes.new("Cooling joints")
    rock.to_mesh(mesh)
    rock.free()
    bpy.context.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
    return mesh


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shape = make_stacks()
    root = Path(__file__).resolve().parents[3]
    target = root / 'src/rendering/odyssey/chapter-environments/earth-core-basalt.js'
    with target.open('w', encoding='utf-8', newline='\n') as f:
        f.write("// Blender bake from scripts/blender/odyssey/core_basalt.py. Y up, 1/1000 units.\n")
        for key, values in [
            ('BASALT_POINTS', [round(k*1000) for v in shape.vertices for k in (v.co.x, v.co.z, -v.co.y)]),
            ('BASALT_FACES', [i for face in shape.polygons for i in face.vertices]),
        ]:
            f.write("export const " + key + " = [\n")
            for j in range(0, len(values), 15):
                f.write("    " + ", ".join(map(str, values[j:j+15])) + ",\n")
            f.write("];\n")
    if "--" in sys.argv and sys.argv[-1].endswith(".blend"):
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()))
    print("Basalt", len(shape.vertices), len(shape.polygons))
