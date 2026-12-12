"""Blender 5.3. Rebuild the pier's gondola, hull and sail without touching the scene.

blender --background --factory-startup --python scripts/blender/synthwave_pier.py
The game merges these small indexed tables into the animated wheel and boat draws.
Coordinates are right-handed, Y up. Cabins hang from the origin. Hulls are one
length overall, sail heights are fractions of the rig height.
"""
import hashlib
import json
import math
from pathlib import Path

import bmesh
from mathutils import Vector

ASSETS = Path(__file__).resolve().parents[2] / "src/themes/synthwave-sunset/assets"


def build(draw):
    bm = bmesh.new()

    def strip(rings, slot, closed=True, cap=False):
        rows = [[bm.verts.new(p) for p in row] for row in rings]
        for j, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(len(a) - int(not closed)):
                k = (i + 1) % len(a)
                face = bm.faces.new([a[i], b[i], b[k], a[k]])
                face.material_index = slot[j] if isinstance(slot, list) else slot
        if cap:
            for row in [rows[0], rows[-1]]:
                bm.faces.new(row).material_index = slot if isinstance(slot, int) else 0

    def tube(a, b, r, slot):
        axis = (Vector(b) - Vector(a)).normalized()
        u = axis.orthogonal().normalized() * r
        v = axis.cross(u)
        strip([[Vector(p) + d for d in (u, v, -u, -v)] for p in (a, b)], slot)

    try:
        draw(strip, tube)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        bm.verts.index_update()
        bm.normal_update()
        assert all(face.calc_area() > 1e-8 for face in bm.faces)
        return {
            "xyz": [round(c * 10000) for v in bm.verts for c in v.co],
            "normal": [round(c * 127) for v in bm.verts for c in v.normal],
            "index": [v.index for f in bm.faces for v in f.verts],
            "slot": [f.material_index for f in bm.faces],
        }
    finally:
        bm.free()


def gondola(strip, tube):
    # A flared enamel bucket with rolled sills, an amber lantern and a
    # scalloped canopy. Separate window posts keep the glazing legible.
    angles = [(i + 0.5) * math.tau / 12 for i in range(12)]

    def ring(y, r):
        return [(math.cos(a) * r, y, math.sin(a) * r * 0.81) for a in angles]

    strip([ring(y, r) for y, r in (
        (-3.75, 0.78), (-3.57, 1.27), (-2.88, 1.55), (-2.75, 1.58),
        (-2.64, 1.43), (-1.46, 1.42), (-1.37, 1.78), (-1.22, 1.78),
        (-0.89, 1.25), (-0.71, 0.42))],
        [3, 0, 2, 3, 1, 3, 2, 0, 0], cap=True)
    for a, b in zip(ring(-2.78, 1.51), ring(-1.32, 1.49)):
        tube(a, b, 0.079, 3)
    for side in (-1, 1):
        tube((0, 0, 0), (0.82 * side, -0.88, 0), 0.095, 3)
    tube((0, 0, -2.22), (0, 0, 2.22), 0.115, 3)


def yacht(strip, tube):
    # Sheer rising towards the stem, fine entry and a cutaway transom.
    stations = [(-0.49, 0.075, 0.11), (-0.34, 0.125, 0.09), (-0.08, 0.149, 0.084),
                (0.16, 0.125, 0.091), (0.34, 0.073, 0.11), (0.51, 0.004, 0.147)]

    def rim(width, height, length=1):
        return [(x * length, h * height, z * width) for x, z, h in stations]

    strip([rim(0.65, -0.3, 0.84), rim(1, 0.79), rim(1, 1), rim(-1, 1),
           rim(-1, 0.79), rim(-0.65, -0.3, 0.84)], [0, 2, 0, 2, 0], False)
    for sign in (-1, 1):
        strip([[(-0.27, 0.08, sign * 0.1), (0.18, 0.08, sign * 0.1)],
               [(-0.22, 0.16, sign * 0.082), (0.08, 0.16, sign * 0.082)]], 3, False)
        tube((-0.23, 0.16, sign * 0.08), (0.09, 0.16, sign * 0.08), 0.012, 2)


def canvas(strip, tube):
    # Reef bands following the camber. The clew pulls the belly of the sail
    # round the mast. The luff and the foot stay put as the panels fill.
    rows = []
    for h in (0, 0.08, 0.12, 0.38, 0.62, 0.76, 0.82, 0.98):
        row = []
        for j in range(7):
            f = j / 6
            belly = math.sin(f * math.pi) * math.sin(math.pi * h)
            chord = (1 - h) * f
            row.append((chord + 0.075 * math.sin(h * math.pi) * f,
                        h + 0.04 * chord, 0.24 * belly))
        rows.append(row)
    strip(rows, [1, 4, 1, 1, 1, 4, 1], False)


def bake(dest=ASSETS):
    models = {builder.__name__: build(builder) for builder in (gondola, yacht, canvas)}
    path = dest / "pier.json"
    path.write_bytes((json.dumps(models, separators=(",", ":")) + "\n").encode())
    data = path.read_bytes()
    entry = dict(file=path.name, bytes=len(data), sha256=hashlib.sha256(data).hexdigest(),
                 kind="pier", generator="scripts/blender/synthwave_pier.py",
                 triangles={k: len(v["slot"]) for k, v in models.items()})
    manifest = dest / "asset-manifest.json"
    if manifest.exists():
        info = json.loads(manifest.read_text(encoding="utf-8"))
        info["assets"] = [a for a in info["assets"] if a["file"] != path.name] + [entry]
        manifest.write_bytes((json.dumps(info, ensure_ascii=False, indent=2) + "\n").encode())
    return entry


if __name__ == "__main__":
    print(bake())
