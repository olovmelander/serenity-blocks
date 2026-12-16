"""Bake the fluted tower at the end of the boulevard. Blender 5.3, background.

blender -b --factory-startup --python scripts/blender/odyssey/first_light.py
Optional -- <output.js> <preview.blend> redirects the bake for Playground studies.
One unit equals one Odyssey city unit. The mast tip must stay at 520.
"""
import math
from pathlib import Path
import sys

import bmesh
import bpy

GLASS, BRONZE, CHASE, GOLD, LANTERN = range(5)
ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / "src/rendering/odyssey/chapter-environments/shared/odyssey-spire-mesh.js"


def model():
    bm = bmesh.new()

    def face(points, finish):
        bm.faces.new(points).material_index = finish

    def loft(sections, finishes, sides=8):
        """Elliptical clipped corners. A finish belongs to the band above a section."""
        previous = None
        for i, (z, rx, ry, cx, cy) in enumerate(sections):
            ring = []
            for j in range(sides):
                angle = (j + .5) * math.tau / sides
                x, y = math.cos(angle), math.sin(angle)
                if sides == 8:
                    x = math.copysign(.48 if abs(x) < .6 else 1, x)
                    y = math.copysign(.48 if abs(y) < .6 else 1, y)
                ring.append(bm.verts.new((cx + rx*x, cy + ry*y, z)))
            if previous is None:
                face(ring[::-1], BRONZE)
            else:
                for j in range(sides):
                    face([previous[j-1], previous[j], ring[j], ring[j-1]], finishes[i-1])
            previous = ring
        face(ring, BRONZE)

    def centred(sections, finishes, sides=8):
        loft([(z, r, r*depth, 0, 0) for z, r, depth in sections], finishes, sides)

    # A continuous glass spine with splayed feet and chamfered setbacks.
    centred([(0, 43, .64), (39, 39, .64), (55, 31, .68), (143, 25, .71),
             (169, 19, .74), (264, 15, .81), (299, 12, .88),
             (359, 9.5, .92), (394, 6, 1), (421, 3.4, 1)],
            [GLASS, BRONZE, GLASS, GLASS, GLASS, GLASS, GLASS, GLASS, CHASE])

    # The outer wings leave narrow openings either side of the crown.
    for sign in [-1, 1]:
        for foot, width, end, outer in [(0, 42, 145, 30), (41, 32, 262, 19), (150, 21, 357, 15)]:
            loft([(foot, 5, 6, sign*(width-2), 0),
                  (end-43, 3.4, 4.2, sign*outer, 0),
                  (end-15, 2, 2.7, sign*(outer-.8), 0),
                  (end, .35, .55, sign*(outer-2), 0)], [BRONZE, CHASE, GOLD])
        # Bright inlaid strips in the glass follow the two setbacks.
        for side in (-1, 1):
            loft([(0, 1.5, 1.8, sign*14, side*27),
                  (55, 1.65, 1.6, sign*12, side*21),
                  (144, 1.35, 1.5, sign*10, side*17.8),
                  (169, 1.18, 1.4, sign*7.7, side*14),
                  (265, 1.08, 1.3, sign*5.7, side*12),
                  (301, .78, .92, sign*4.8, side*10.4),
                  (374, .6, .84, sign*3.4, side*7.6)], [CHASE]*6, 4)

    # Four inhabited galleries with overhanging brass eaves.
    for z, r, h in [(48, 41, 9), (151, 31, 8), (284, 25, 12), (370, 16, 8)]:
        centred([(z-h, r*.54, .87), (z, r, .87), (z+1.6, r, .87),
                 (z+2, r*.92, .87), (z+h, r*.86, .87), (z+h+.9, r, .87),
                 (z+h+2.6, r, .87), (z+h+4, r*.55, .87)],
                [BRONZE, CHASE, BRONZE, LANTERN, BRONZE, GOLD, BRONZE], 12)
    centred([(399, 5.3, 1), (435, 4, 1), (439, 7.3, 1), (442, 7.3, 1),
             (445, 3, 1), (478, 2, 1), (520, .46, 1)],
            [BRONZE, BRONZE, GOLD, BRONZE, CHASE, GOLD])
    for s in (-1, 1):
        loft([(368, 2.2, 2, s*10, 0), (404, 1.6, 1.6, s*9, 0),
              (423, .35, .4, s*8, 0)], [BRONZE, CHASE])
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method='FIXED')
    bm.normal_update()
    mesh = bpy.data.meshes.new("First light")
    bm.to_mesh(mesh)
    bm.free()
    tower = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(tower)
    for name, colour in zip(("Glass", "Bronze", "Channel", "Eaves", "Gallery"),
                            ((.018, .035, .12), (.24, .09, .04), (0, .66, 1),
                             (1, .53, .07), (1, .84, .45))):
        material = bpy.data.materials.new(name)
        material.diffuse_color = (*colour, 1)
        mesh.materials.append(material)
    assert not mesh.validate()
    return mesh


def write_array(f, name, values, n):
    f.write("export const " + name + " = [\n")
    for start in range(0, len(values), n):
        f.write("    " + ", ".join(map(str, values[start:start+n])) + ",\n")
    f.write("];\n")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = model()
    pos = [round(a*100) for v in mesh.vertices for a in (v.co.x, v.co.z, -v.co.y)]
    triangles = [a for p in mesh.polygons for a in (*p.vertices, p.material_index)]
    file = Path(args[0]) if args else DEST
    file.parent.mkdir(parents=True, exist_ok=True)
    with file.open("w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by scripts/blender/odyssey/first_light.py. Centimetres, triangles with finish.\n")
        write_array(f, "SPIRE_POINTS", pos, 15)
        write_array(f, "SPIRE_FACES", triangles, 20)
    if len(args) > 1:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(args[1]).resolve()))
    print("Tower", len(mesh.vertices), "vertices", len(mesh.polygons), "triangles")
