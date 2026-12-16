"""Painted Ages hilltop pavilion. Run in an empty Blender scene with --python.
One quarter of the roof, braces and lanterns ships. Rotate it four ways,
then place the terrace and its single stair in painted-ages-props.js.
Metres, Y up, +Z towards the approach in the tables below.
"""

import json
from math import cos, sin, tau
from pathlib import Path

import bpy
import bmesh

OUT = Path(__file__).resolve().parents[2] / "src/themes/painted-ages/painted-ages-pavilion-model.js"
WOOD, RED, TILE, GOLD, STONE, PAPER, GLASS, BEAM, SCREEN = range(9)
COLORS = ("965838", "b63217", "183242", "ffc869", "897d71", "ff602e", "fff5ba", "301728", "ffb95a")


def build():
    scene = bpy.context.scene
    points, faces, kinds = [], [], []
    indices = {}

    def face(kind, *verts):
        corners = []
        for x, y, z in verts:
            v = tuple(round(q, 3) for q in (x, -z, y))
            if v not in indices:
                indices[v] = len(points)
                points.append(v)
            corners.append(indices[v])
        faces.append(corners)
        kinds.append(kind)

    def connect(kind, a, b, closed=False):
        for i in range(0 if closed else 1, len(a)):
            face(kind, a[i - 1], a[i], b[i], b[i - 1])

    def box(kind, x, y, z, w, h, d):
        a, b = [[(x + i*w/2, level, z + j*d/2) for i, j in
                 ((-1, 1), (1, 1), (1, -1), (-1, -1))] for level in (y-h/2, y+h/2)]
        face(kind, *reversed(a))
        connect(kind, a, b, True)
        face(kind, *b)

    def lathe(kind, x, z, profile, sides=8):
        prev = None
        for y, radius in profile:
            ring = [(x + radius*cos(tau*i/sides), y, z - radius*sin(tau*i/sides)) for i in range(sides)]
            if prev:
                connect(kind, prev, ring, True)
            prev = ring

    def roof(span, base, neck, rise, kick):
        # The tile surface dips away from each swept hip, then climbs to the upturned tip.
        prev = None
        for t in (0, .13, .32, .55, .8, 1):
            r = span + (neck-span)*t
            row = [(s*r, base + rise*(.18*t + .82*t*t) + kick*abs(s)**3*(1-t)**2, r)
                   for s in (-1, -.92, -.8, -.62, -.36, 0, .36, .62, .8, .92, 1)]
            if prev:
                connect(TILE, prev, row)
            else:
                edge = row
                for material, drop in ((GOLD, .09), (BEAM, .27), (RED, .39)):
                    underside = [(x, y-drop, z) for x, y, z in row]
                    connect(material, underside, edge)
                    edge = underside
                for i in range(1, len(edge)):
                    face(BEAM, edge[i], edge[i-1], (0, base-.17, 0))
            prev = row
        # The raised coping continues past the eave into a curved horn.
        a = None
        for t in (1, .77, .53, .3, .12, 0, -.052, -.082):
            r = span + (neck-span)*t
            y = base + rise*(.18*t + .82*t*t) + kick*(1-t)**2 + max(0, -t)**2*54
            c = [(r-.12, y-.11, r+.12), (r, y+.22, r), (r+.12, y-.11, r-.12)]
            if a:
                connect(GOLD, a, c)
            a = c

    # Open bays, red columns with brass collars, a low pierced balustrade.
    for x in (-3.55, -1.68, 1.68):
        lathe(RED, x, 3.55, [(.91, .235), (4.72, .19)])
        box(STONE, x, 1.08, 3.55, .63, .36, .63)
        for y in (1.32, 4.12):
            lathe(GOLD, x, 3.55, [(y-.075, .26), (y+.075, .26)])
        for k in range(3):
            box(BEAM if k == 1 else RED, x, 4.35 + k*.22, 3.65, .56+k*.46, .22, .76+.28*k)
    for x in (-2.62, 2.62):
        box(RED, x, 1.83, 3.55, 1.9, .14, .16)
        for dx in (-.42, 0, .42):
            box(RED, x+dx, 1.42, 3.55, .09, .76, .12)
    box(RED, 0, 4.85, 3.55, 7.55, .32, .5)
    box(GOLD, 0, 5.05, 3.55, 7.6, .1, .54)
    # Amber paper screens in the inner bay and the upper lantern storey.
    for y, z, h, width in ((2.93, 1.1, 3.85, 2.2), (7.4, 2.47, 1.76, 4.94)):
        face(SCREEN, (-z, y-h/2, z), (z, y-h/2, z), (z, y+h/2, z), (-z, y+h/2, z))
        for i in range(-2, 2):
            box(RED, width*i/4, y, z, .13, h, .16)
        for dy in (-.32, .29):
            box(BEAM, 0, y+h*dy, z, width, .1, .15)
    roof(6.6, 5.65, 2.43, 1.25, 1.1)
    roof(5.18, 8.53, .24, 3.32, 1.37)
    # The spire is one quadrant per copy, hence a strip instead of a whole lathe.
    last = None
    for y, r in ((11.74, .41), (12.07, .64), (12.36, .24), (12.65, .4), (13.77, .032)):
        arc = [(r*sin(i*tau/16), y, r*cos(i*tau/16)) for i in range(-2, 3)]
        if last:
            connect(GOLD, last, arc)
        last = arc
    # Pendant lantern at the end of one bracket, with a cap, foot and silk tassel.
    x = 4.86
    box(BEAM, x, 5.52, x, .09, 1.3, .09)
    lathe(PAPER, x, x, [(3.67, .28), (3.85, .51), (4.36, .62), (4.87, .51), (5.05, .28)])
    for y in (3.63, 5.09):
        box(GOLD, x, y, x, .65, .14, .65)
    lathe(RED, x, x, [(2.84, .19), (3.56, .07)], 5)

    mesh = bpy.data.meshes.new("Painted Ages | one bay")
    mesh.from_pydata(points, [], faces)
    for color in COLORS:
        mat = bpy.data.materials.new("Pavilion " + color)
        mat.diffuse_color = [v/255 for v in bytes.fromhex(color)] + [1]
        mesh.materials.append(mat)
    for poly, kind in zip(mesh.polygons, kinds):
        poly.material_index = kind
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method='BEAUTY')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    assert not mesh.validate() and all(p.area > 1e-6 for p in mesh.polygons)
    for i in range(4):
        obj = bpy.data.objects.new("Lantern pavilion", mesh)
        obj.rotation_euler.z = tau*i/4
        scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    # Compact integer millimetres. Keep face material alongside the triangle.
    xyz = [round(v*1000) for p in mesh.vertices for v in (p.co.x, p.co.z, -p.co.y)]
    tris = [v for p in mesh.polygons for v in (*p.vertices, p.material_index)]
    text = "/** Baked by scripts/blender/painted_ages_pavilion.py. One bay, in millimetres. */\n"
    for name, data in (("BAY_XYZ", xyz), ("BAY_FACES", tris)):
        text += "export const " + name + " = [\n"
        for i in range(0, len(data), 16):
            text += "    " + json.dumps(data[i:i+16])[1:-1] + ",\n"
        text += "];\n"
    OUT.write_text(text, encoding="utf-8", newline="\n")
    return {"vertices": len(mesh.vertices), "triangles": len(mesh.polygons)*4, "bytes": len(text)}


if __name__ == "__main__":
    build()
