"""Rebuild the three near lodgepole snags with Blender 5.3.

From the repo root, run blender --background --python scripts/blender/thermal_bloom_snags.py.
The skin cage stays editable. Only the evaluated triangles ship. Scale each
tree at its planting site in Three, using one unit per tree height.
"""
import json
from math import cos, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

DEST = Path(__file__).resolve().parents[2] / 'src/themes/thermal-bloom/thermal-bloom-snags.json'


def snag(tree):
    rng = Random(5407 + tree)
    points, edges, radii = [], [], []

    def node(parent, point, radius):
        i = len(points)
        if parent is not None:
            edges.append((parent, i))
        points.append(Vector(point))
        radii.append(radius)
        return i

    def shoot(parent, angle, reach, lift, width, fork=False):
        start = points[parent]
        tip = parent
        for segment, fraction in enumerate((0.3, 0.62, 1.0)):
            bearing = angle + rng.uniform(-0.15, 0.15)
            z = lift * fraction + reach * (-0.12 if segment == 1 else 0)
            end = start + Vector((cos(bearing) * reach * fraction, sin(bearing) * reach * fraction, z))
            tip = node(tip, end, width * (1.0, 0.58, 0.17)[segment])
            if fork and segment == 1:
                shoot(tip, bearing + rng.choice((-0.81, 0.93)), reach * 0.38, reach * 0.24, width * 0.45)

    # Root buttresses alternate around the trunk. Ends go below the sinter.
    base = node(None, (0, 0, -0.024), 0.041)
    for i in range(5):
        h = 0.008 + 0.012 * i
        base = node(base, (0, 0, h), 0.034 - h * 0.12)
        a = i * 2.4
        knuckle = node(base, (0.046 * cos(a), 0.046 * sin(a), 0.02), 0.017)
        node(knuckle, (0.118 * cos(a), 0.118 * sin(a), -0.02), 0.006)

    # A bent leader, a tall split crown and a broken stump. Leave windward
    # gaps and larger limbs lower down, with only a few thin ends surviving.
    lean = (0.087, -0.078, 0.028)[tree]
    for i in range(18):
        h = 0.105 + i * 0.05
        x = h * lean + 0.017 * sin(h * 9 + tree) * h
        y = 0.023 * h * sin(h * 7 - tree)
        radius = (0.029 - h * 0.021) * rng.uniform(0.94, 1.06)
        base = node(base, (x, y, h), radius)
        if i == (11, 13, 9)[tree]:
            shoot(base, 0.4 + tree * 2.6, (0.12, 0.135, 0.09)[tree], (0.33, 0.16, 0.36)[tree], 0.012, True)
        elif i > 0 and rng.random() > 0.19:
            reach = rng.uniform(0.09, 0.32) * (1.14 - h * 0.65)
            if tree == 2:
                reach *= 0.66
            shoot(base, i * 2.4 + tree + rng.uniform(-0.55, 0.55), reach,
                  reach * rng.uniform(-0.34, 0.8), radius * 0.44, reach > 0.125)
    for side in (-1, 1):
        node(base, (x + 0.012 * side, y, 0.988 + 0.019 * side), 0.002)

    mesh = bpy.data.meshes.new('Snag cage')
    mesh.from_pydata(points, edges, [])
    mesh.update()
    ob = bpy.data.objects.new('Lodgepole %d' % (tree + 1), mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.location.x = tree
    skin = ob.modifiers.new('Bark and branch collars', 'SKIN')
    skin.use_smooth_shade = True
    skin.branch_smoothing = 0.35
    for i, v in enumerate(mesh.skin_vertices[0].data):
        v.radius = (radii[i], radii[i] * 0.84)
        v.use_root = i == 0
    smooth = ob.modifiers.new('Weathered wood', 'SUBSURF')
    smooth.levels = 1
    simplify = ob.modifiers.new('Overlook silhouette', 'DECIMATE')
    simplify.ratio = 0.12
    bpy.context.view_layer.update()
    evaluated = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    surface = evaluated.to_mesh()
    surface.calc_loop_triangles()
    xyz = [round(c * 10000) for v in surface.vertices for c in (v.co.x, v.co.z, -v.co.y)]
    indices = [i for face in surface.loop_triangles for i in face.vertices]
    evaluated.to_mesh_clear()
    return [xyz, indices]


def bake():
    trees = [snag(i) for i in range(3)]
    DEST.write_text(json.dumps(trees, separators=(',', ':')) + '\n', encoding='utf8', newline='\n')
    return {'triangles': [len(t[1]) // 3 for t in trees], 'bytes': DEST.stat().st_size}


if __name__ == '__main__':
    print(bake())
