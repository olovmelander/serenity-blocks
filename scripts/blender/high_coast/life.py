"""Bake High Coast's two small instanced meshes. Run with Blender --background --python this_file.

Work in private BMeshes. Coordinates in the exported tables are integer millimetres
in the game's frame (Y up, -Z forward). The fourth value is a material region.
"""
import json
import math
from pathlib import Path
from random import Random

import bmesh
from mathutils import Vector

DEST = Path(__file__).resolve().parents[3] / "src/themes/high-coast/assets/coastal-life.json"


def gull(mesh, vertex):
    # Sections along the keel. A white belly, a short neck and domed forehead.
    def loft(sections, region):
        prev = []
        for z, h, width, depth in sections:
            ring = [vertex((width * math.cos(i * math.pi / 4),
                            h + depth * math.sin(i * math.pi / 4), z), region) for i in range(8)]
            if prev:
                for i in range(8):
                    mesh.faces.new([prev[i - 1], prev[i], ring[i], ring[i - 1]])
            else:
                mesh.faces.new(ring[::-1])
            prev = ring
        mesh.faces.new(prev)

    loft([(-.27, .034, .019, .025), (-.235, .045, .045, .051), (-.19, .04, .053, .059),
          (-.14, .016, .052, .059), (-.069, 0, .079, .078), (.04, 0, .077, .069),
          (.185, .015, .034, .026)], 0)
    loft([(-.345, .017, .004, .005), (-.323, .03, .009, .01), (-.259, .036, .021, .021)], 3)
    tail = [vertex(p, 0) for p in [(-.033, .02, .113), (-.102, .028, .30),
                                    (0, .023, .34), (.102, .028, .30), (.033, .02, .113)]]
    mesh.faces.new(tail)

    # Gull-wing bend at the wrist, camber in each section, swept primary feathers.
    for side in (-1, 1):
        previous = []
        for span, y, leading, trailing, region in [
                (.03, .027, -.09, .106, 0), (.19, .088, -.06, .147, 1),
                (.353, .112, -.103, .068, 1), (.471, .082, -.060, .073, 1),
                (.562, .028, -.003, .099, 2), (.685, -.025, .107, .14, 2),
                (.747, -.032, .166, .17, 0)]:
            row = [vertex((side * span, y + lift * (trailing - leading),
                           leading + t * (trailing - leading)), region)
                   for t, lift in [(0, 0), (.31, .12), (1, -.06)]]
            if previous:
                for i in (0, 1):
                    face = [previous[i], previous[i+1], row[i+1], row[i]]
                    mesh.faces.new(face if side > 0 else face[::-1])
            previous = row


def heath(mesh, vertex):
    rng = Random(2139)
    up = Vector((0, 1, 0))
    for k in range(24):
        a = k * 2.4
        lean = Vector((math.cos(a), 0, math.sin(a)))
        right = lean.cross(up)
        root = lean * rng.uniform(.015, .105)
        flower = k < 8
        grass = 8 <= k < 15
        h = rng.uniform(.24, .38) if flower else rng.uniform(.14, .42 if grass else .23)
        spread = rng.uniform(.03, .18)
        width = .008 if grass else .015
        def at(t):
            return root + lean * (t * t * spread) + up * (h * t - .075)
        # Tapered, curving rush blades. Woody stems carry alternating leaves.
        old = None
        for t in (0, .53, .88, 1.0):
            w = width * (1 - .96 * t ** 3)
            row = [vertex(at(t) + right * (j * w), int(grass)) for j in (-1, 1)]
            if old:
                mesh.faces.new(old + row[::-1])
            old = row
        if not grass:
            for j in range(4):
                t = .38 + j * (.081 if flower else .13)
                p = at(t)
                reach = right * ((-1) ** j * .042) + up * .043
                mesh.faces.new([vertex(p, 0), vertex(p + reach * .56 + lean * .024, 0),
                                vertex(p + reach, 0), vertex(p + reach * .46 - lean * .011, 0)])
        if flower:
            for j in range(5):
                t = .68 + j * .08
                c = at(t) + right * ((-1) ** j * .011)
                # Tiny bell clusters taper to pale buds. Keep them solid when seen end-on.
                radius = .019 - j * .002
                ring = [vertex(c + (right * math.cos(i * math.pi / 2)
                                    + lean * math.sin(i * math.pi / 2)) * radius, 2)
                        for i in range(4)]
                top = vertex(c + up * .017, 3)
                for i in range(4):
                    mesh.faces.new([ring[i - 1], ring[i], top])
                mesh.faces.new(ring[::-1])


def bake(make):
    mesh = bmesh.new()
    try:
        part = mesh.verts.layers.int.new("region")

        def vertex(position, region):
            v = mesh.verts.new(position)
            v[part] = region
            return v

        make(mesh, vertex)
        bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
        mesh.verts.index_update()
        return dict(vertices=[n for v in mesh.verts for n in
                              (*[round(c * 1000) for c in v.co], v[part])],
                    indices=[v.index for f in mesh.faces for v in f.verts])
    finally:
        mesh.free()


def write(path=DEST):
    data = {make.__name__: bake(make) for make in (gull, heath)}
    path.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    return {key: len(value["indices"]) // 3 for key, value in data.items()}


if __name__ == "__main__":
    print(write())
