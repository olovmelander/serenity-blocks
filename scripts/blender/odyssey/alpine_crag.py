"""Broken buttress and its two flanking flakes on the approach to the summit.

blender --background --factory-startup --python scripts/blender/odyssey/alpine_crag.py
An optional -- <preview.blend> saves the editable Blender scene.
"""
from pathlib import Path
import sys

import bmesh
import bpy


def flake(body, sections):
    """Loft irregular triangular and trapezoidal joints above a buried root."""
    last = []
    for z, cx, cy, corners in sections:
        ring = [body.verts.new((cx + x, cy + y, z + dz)) for x, y, dz in corners]
        if not last:
            body.faces.new(ring[::-1])
        else:
            for i, current in enumerate(ring):
                body.faces.new((last[i-1], last[i], current, ring[i-1]))
        last = ring
    body.faces.new(last)


def outline(points, k=1):
    return [(x*k, y*k, z) for x, y, z in points]


def make():
    m = bmesh.new()
    base = [(-.51, -.28, 0), (-.18, -.56, 0), (.48, -.35, 0), (.41, .32, 0), (-.30, .51, 0)]
    flake(m, [
        (-.93, .00, .0, outline(base, 1.15)),
        (.31, -.09, .04, [(-.45, -.25, -.22), (-.14, -.5, .15), (.41, -.32, 0),
                           (.4, .26, -.12), (-.27, .38, .08)]),
        (.88, -.11, .13, [(-.29, -.16, -.26), (-.06, -.30, -.08), (.27, -.19, .05),
                           (.23, .14, .12), (-.18, .24, -.07)]),
    ])
    flake(m, [
        (-.81, .53, .0, outline(base, .69)),
        (.44, .45, .05, [(-.16, -.16, -.09), (.01, -.29, .11), (.22, -.18, .26),
                           (.20, .14, .13), (-.07, .19, -.04)]),
    ])
    flake(m, [
        (-.89, -.54, -.1, outline(base, .65)),
        (.24, -.58, -.1, [(-.18, -.09, -.12), (-.03, -.19, .09), (.21, -.13, .2),
                            (.13, .18, .09), (-.1, .2, -.03)]),
    ])
    bmesh.ops.triangulate(m, faces=list(m.faces))
    bmesh.ops.recalc_face_normals(m, faces=list(m.faces))
    mesh = bpy.data.meshes.new("Windward buttress")
    m.to_mesh(mesh)
    m.free()
    bpy.context.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
    return mesh


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shape = make()
    out = Path(__file__).resolve().parents[3] / "src/rendering/odyssey/world/odyssey-crag-mesh.js"
    with out.open("w", encoding="utf-8", newline="\n") as f:
        f.write("// Blender bake from scripts/blender/odyssey/alpine_crag.py. Y up, units × 1000.\n")
        for key, values in [
            ("CRAG_POINTS", [round(k*1000) for v in shape.vertices for k in (v.co.x, v.co.z, -v.co.y)]),
            ("CRAG_FACES", [i for face in shape.polygons for i in face.vertices]),
        ]:
            f.write("export const " + key + " = [\n")
            for j in range(0, len(values), 15):
                f.write("    " + ", ".join(map(str, values[j:j+15])) + ",\n")
            f.write("];\n")
    if "--" in sys.argv and sys.argv[-1].endswith(".blend"):
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()))
    print("Crag", len(shape.vertices), len(shape.polygons))
