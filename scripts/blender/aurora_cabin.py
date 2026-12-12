"""Bake the distant Aurora cabin. Run in background Blender from the repository root.

The roof is a single deep snow cap with rounded eaves. Timber, snow and light are
face groups so the game's one material can light all of the windows independently.
"""
import json
from pathlib import Path

import bpy


def bake(destination):
    vertices, faces, surfaces = [], [], []

    def extrusion(section, front, back, surface):
        start = len(vertices)
        size = len(section)
        for plane in (front, back):
            for x, z in section:
                vertices.append((x, plane, z))
        faces.append([start + k for k in range(size)])
        faces.append([start + size + k for k in reversed(range(size))])
        for k in range(size):
            a, b = start + k, start + (k + 1) % size
            faces.append([a, a + size, b + size, b])
        surfaces.extend([surface] * (size + 2))

    def box(x, y, z, w, d, h, surface=0):
        extrusion([(x - w, z), (x + w, z), (x + w, z + h), (x - w, z + h)], y - d, y + d, surface)

    extrusion([(-5, -1), (5, -1), (5, 3.9), (0, 7.3), (-5, 3.9)], -6, 6, 0)
    extrusion([(-6.1, 3), (0, 7.1), (6.1, 3), (6.1, 3.55), (0, 7.7),
               (-6.1, 3.55)], -7.3, 6.7, 0)
    extrusion([(-6.25, 3.45), (0, 7.6), (6.25, 3.45), (6.27, 4), (5.9, 4.38),
               (0.53, 8.15), (-0.25, 8.35), (-1.1, 8.08), (-6.05, 4.31)], -7.44, 6.82, 1)
    box(2.9, 2.4, 5, 0.6, 0.62, 3.8)
    box(2.9, 2.4, 8.7, 0.76, 0.74, 0.38, 1)
    for sign in (-1, 1):
        box(sign * 4.6, -6.86, 0, 0.2, 0.22, 3.8)
        box(sign * 2.89, -6.08, 1.14, 0.83, 0.06, 1.47, 2)
        for y in (-3.64, -1.32, 3.4):
            box(sign * 5.055, y, 1.15, 0.05, 0.8, 1.45, 2)
    box(0, -6.05, 4.68, 0.68, 0.05, 1.25, 2)
    box(0, -6.63, -0.15, 5.4, 0.99, 0.45, 1)

    mesh = bpy.data.meshes.new("Aurora · lakeshore cabin")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.calc_loop_triangles()
    data = {
        "points": [[round(v.co.x, 3), round(v.co.z, 3), round(-v.co.y, 3)] for v in mesh.vertices],
        "faces": [[*t.vertices, surfaces[t.polygon_index]] for t in mesh.loop_triangles],
    }
    bpy.data.meshes.remove(mesh)
    destination.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    return {"vertices": len(data["points"]), "triangles": len(data["faces"])}


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    bake(root / "src/themes/aurora/assets/shore-cabin.json")
