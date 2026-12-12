"""Bake the small reef fish for Ocean. Run with Blender 5, --python <file> -- <output.json>.

The body is a closed loft, nose along +Z in the game's Y-up frame. Detached paired
pectoral fins and the dorsal, anal and caudal fins have their own normals and flex.
Only a temporary mesh is used. Nothing is linked into the active scene.
"""
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy


def bake(destination):
    mesh = bpy.data.meshes.new("Ocean reef fish loft")
    body = bmesh.new()
    try:
        # Distance from lip, girth, back, belly. The short head rounds into a
        # high shoulder, then tapers into the peduncle below the dorsal fin.
        rings = [
            (0.012, 0.022, 0.044, -0.035),
            (0.069, 0.054, 0.112, -0.087),
            (0.158, 0.081, 0.154, -0.137),
            (0.284, 0.095, 0.174, -0.159),
            (0.425, 0.081, 0.167, -0.148),
            (0.565, 0.054, 0.119, -0.100),
            (0.675, 0.028, 0.063, -0.047),
            (0.765, 0.015, 0.041, -0.030),
        ]
        sides = 10
        start = body.verts.new((0, -0.008, 0.50))
        last = None
        for z, girth, top, bottom in rings:
            row = []
            for k in range(sides):
                a = k * math.tau / sides
                h = 0.5 + 0.5 * math.cos(a)
                row.append(body.verts.new((girth * math.sin(a), bottom + h * (top - bottom), 0.5 - z)))
            for k in range(sides):
                if last is None:
                    body.faces.new((start, row[k], row[k-1]))
                else:
                    body.faces.new((last[k-1], last[k], row[k], row[k-1]))
            last = row
        tip = body.verts.new((0, 0.005, -0.305))
        for k in range(sides):
            body.faces.new((tip, last[k-1], last[k]))
        bmesh.ops.recalc_face_normals(body, faces=list(body.faces))
        bmesh.ops.triangulate(body, faces=list(body.faces), quad_method='BEAUTY')
        body.to_mesh(mesh)
        mesh.update()
        vertices = [[round(n * 10000) for n in (*v.co, *v.normal)] for v in mesh.vertices]
        faces = [list(p.vertices) for p in mesh.polygons]
        # Bases and trailing edges of the fin rays in hundredths of a body length.
        # These double-sided webs flex around the bases in the vertex shader.
        fins = [
            [[0, 14, 33, 0, 16, 29], [0, 16, 20, 0, 23, 16], [0, 15, 7, 0, 21, 2],
             [0, 12, -3, 0, 18, -6], [0, 8, -11, 0, 15, -16], [0, 4, -18, 0, 8, -21]],
            [[0, -13, 9, 0, -16, 3], [0, -10, -5, 0, -17, -10], [0, -4, -17, 0, -10, -21]],
            [[0, 4, -23, 0, 14, -43], [0, 3, -26, 0, 12, -48], [0, 1, -28, 0, 5, -50],
             [0, 0, -28, 0, -5, -50], [0, -2, -26, 0, -11, -48], [0, -3, -23, 0, -13, -43]],
        ]
        for sign in (-1, 1):
            fins.append([[8*sign, 2, 25, 16*sign, 1, 13], [9*sign, -1, 22, 18*sign, -3, 7],
                         [8*sign, -4, 20, 16*sign, -7, 7], [7*sign, -6, 21, 13*sign, -9, 11]])
        record = {"vertices": vertices, "faces": faces, "fins": fins}
        destination = Path(destination)
        destination.parent.mkdir(exist_ok=True, parents=True)
        destination.write_text(json.dumps(record, separators=(",", ":")) + "\n", encoding="utf-8")
        return {"vertices": len(vertices), "triangles": len(faces), "webs": len(fins)}
    finally:
        body.free()
        bpy.data.meshes.remove(mesh)


if __name__ == "__main__":
    bake(sys.argv[sys.argv.index("--") + 1])
