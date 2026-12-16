"""Model the crown and three families of basalt outcrop for the Odyssey reef.

    blender -b --factory-startup --python scripts/blender/odyssey/odyssey_reef.py

Build in a private scene. Unit radius, three units tall. World placement, contacts with
the bed and coral, lighting and normal smoothing happen in the world's bake worker.
"""

import base64
import math
from pathlib import Path
import random
import struct
import textwrap

import bpy
import bmesh
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree


OUT = Path(__file__).resolve().parents[3] / "src/rendering/odyssey/world/odyssey-reef-rock-forms.js"
# Foot and cap centres (x, y), height, half-width, depth, width at top as a fraction of foot.
# Positive y points into the picture from orb ten. Each spine is split into satellite slabs.
FORMS = {
    "Crown": [
        (0, 0, 0, 0, 1, .84, .83, .50),
        (-.23, -.05, -.38, .03, .93, .57, .51, .38),
        (.35, -.28, .49, -.30, .71, .47, .39, .38),
        (.02, -.38, -.10, -.58, .62, .62, .48, .42),
        (-.38, -.25, -.59, -.35, .50, .55, .50, .63),
        (.33, .28, .34, .41, .83, .54, .50, .52),
    ],
    "Saddle": [
        (.08, 0, .03, 0, 1, .67, .81, .39),
        (-.38, -.1, -.51, -.06, .85, .56, .48, .3),
        (-.06, -.15, -.17, -.22, .62, .68, .49, .6),
        (.35, .09, .27, .13, .57, .64, .5, .61),
        (.01, -.4, .2, -.56, .36, .51, .56, .59),
    ],
    "Rake": [
        (0, 0, .22, .02, 1, .66, .72, .24),
        (-.32, .03, -.09, .01, .87, .57, .66, .35),
        (-.51, 0, -.38, -.14, .70, .44, .54, .39),
        (-.6, -.28, -.51, -.19, .45, .45, .48, .67),
        (-.08, -.34, .18, -.35, .49, .72, .53, .42),
        (.36, .06, .43, .03, .32, .51, .64, .76),
    ],
    "Bastion": [
        (0, .05, -.12, .04, 1, .85, .68, .45),
        (.05, -.36, .13, -.34, .72, .64, .49, .54),
        (-.42, -.14, -.51, -.05, .6, .62, .49, .30),
        (.47, .18, .56, .19, .78, .50, .45, .4),
        (.35, -.27, .37, -.32, .45, .66, .54, .63),
    ],
}


def spine(bm, rng, spec, crown):
    x, y, tx, ty, height, rx, ry, taper = spec
    n = rng.randrange(6, 10)
    yaw = rng.random()
    widths = [rng.uniform(.83, 1.18) for _ in range(n)]
    slope = .05 if crown else rng.uniform(-.45, .45)
    prev = []
    for h, swell in [(-.19, 1.16), (.23, 1), (.59, .87), (.83, 1.02), (.96, 1.05), (1, .81)]:
        row = []
        for i in range(n):
            angle = yaw + i * math.tau / n + h * .17
            r = (1 - (1 - taper) * h) * widths[i] * swell * rng.uniform(.89, 1.1)
            dx, dy = rx * r * math.cos(angle), ry * r * math.sin(angle)
            row.append(bm.verts.new((x + (tx - x) * h + dx, y + (ty - y) * h + dy,
                                      3 * h * height + slope * dx)))
        if not prev:
            bm.faces.new(row[::-1])
        else:
            for i in range(n):
                bm.faces.new([prev[i - 1], prev[i], row[i], row[i - 1]])
        prev = row
    bm.faces.new(prev)


def sculpt(name, specs, rng):
    bm = bmesh.new()
    for i, spec in enumerate(specs):
        spine(bm, rng, spec, name == "Crown" and i == 0)
        x, y, tx, ty, height, rx, ry, taper = spec
        for j in range(3):
            a = (j + rng.random()) * math.tau / 3
            dx, dy = rx * math.cos(a), ry * math.sin(a)
            spine(bm, rng, (x + .68 * dx, y + .68 * dy, tx + .55 * dx, ty + .55 * dy,
                             height * rng.uniform(.37, .88), rx * .44, ry * .45, taper * 1.05), False)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mesh.remesh_voxel_size = .037
    bpy.ops.object.voxel_remesh()
    smooth = obj.modifiers.new("Abrasion", 'SMOOTH')
    smooth.factor, smooth.iterations = .82, 4
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    # Tilt the fracture planes across the cliff. Scale the chips down on the planting shelf.
    verts = [(v, v.normal.copy()) for v in mesh.vertices]
    for v, normal in verts:
        p = v.co
        q = Vector((p.x * 2.4, p.y * 2.4, (p.z - .28 * p.x) * 4.9))
        disp = .092 * noise.noise(q, noise_basis='PERLIN_ORIGINAL') + .035 * noise.noise(q * 2.27)
        p += normal * disp * (.45 if name == "Crown" and p.z > 2.92 else 1)
    mesh.update()
    dec = obj.modifiers.new("Silhouette", 'DECIMATE')
    dec.use_collapse_triangulate = True
    dec.ratio = (1900 if name == "Crown" else 828) / (len(mesh.polygons) * 2)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    obj.select_set(False)
    return obj


def pack(obj):
    m = obj.data
    m.calc_loop_triangles()
    faces = [t.vertices[:] for t in m.loop_triangles]
    tree = BVHTree.FromPolygons([v.co for v in m.vertices], faces, all_triangles=True)
    # Bake short-range sky visibility into the fourth byte. No AO pass at runtime.
    rays = []
    for i in range(42):
        z = (i + .5) / 42
        r = math.sqrt(1 - z * z)
        rays.append(Vector((r * math.cos(2.4 * i), r * math.sin(2.4 * i), z)))
    buf = bytearray(struct.pack("<H", len(m.vertices)))
    for v in m.vertices:
        x, y, z = v.co
        visible = sum(1 for ray in rays if v.normal.dot(ray) > 0 and
                      tree.ray_cast(v.co + v.normal * .004, ray, .58)[0] is None)
        # Z up to Y up. Use extra height range to bury the skirts in the sloping seabed.
        vals = (x / 3 + .5, (z + .9) / 4.1, .5 - y / 3, visible / len(rays))
        buf.extend(round(255 * min(1, max(0, t))) for t in vals)
    for tri in faces:
        buf.extend(struct.pack("<HHH", *tri))
    print(obj.name, len(faces), "triangles", len(buf), "bytes")
    return base64.b64encode(buf).decode("ascii")


def main():
    bpy.context.window.scene = bpy.data.scenes.new("Odyssey reef")
    noise.seed_set(136)
    rng = random.Random(360)
    out = ["// Generated by scripts/blender/odyssey/odyssey_reef.py in Blender.",
           "// LE vertex count (u16), XYZ + sky visibility (4 u8), then triangle indices (u16).",
           "export const REEF_ROCK_FORMS = Object.freeze(["]
    for name, specs in FORMS.items():
        data = pack(sculpt(name, specs, rng))
        out.append("    // " + name)
        out.append("    '" + "'\n    + '".join(textwrap.wrap(data, 112)) + "',")
    OUT.write_text("\n".join(out) + "\n]);\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
