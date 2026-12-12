"""Rebuild Tornado's foreground wheat. Run in Blender with -- <output.js>.

One metre of ripe awned wheat. Bake the small indexed mesh in millimetres for
the instancer, leaving rotation, wind, height and lighting to the vertex stage.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def bake(path):
    vertices, faces, parts = [], [], []

    def point(p, part):
        vertices.append(p)
        parts.append(part)
        return len(vertices) - 1

    # A thin culm, bowed rachis, and folded flag leaf.
    def axis(t):
        return Vector((0.058 * max(0, (t - 0.62) / 0.38) ** 2, 0, t))

    for i, t in enumerate([0, 0.34, 0.58, 0.72, 0.79, 0.87, 0.945]):
        base = len(vertices)
        for j in range(3):
            a = math.tau * j / 3
            point(axis(t) + Vector((math.cos(a), math.sin(a), 0)) * 0.0034, 0)
        if i:
            for j in range(3):
                a, b = base + j, base + (j + 1) % 3
                faces.append((a - 3, b - 3, b, a))

    for sign, start in [(1, 0.49), (-1, 0.62)]:
        for i in range(6):
            t = i / 5
            mid = axis(start) + Vector((sign * 0.21 * t, 0.04 * t, 0.54 * t - 0.46 * t * t))
            half = 0.011 * (1 - t ** 3)
            a = point(mid + Vector((0, -half, -half * t)), 1)
            point(mid + Vector((0, half, half * t)), 1)
            if i:
                faces.append((a - 2, a - 1, a + 1, a))

    # Each spikelet has a keel and two sloping facets. The alternating rows
    # twist a little about the rachis. An awn grows from each tapered tip.
    for i in range(16):
        t = i / 15
        h = 0.747 + t * 0.166
        turn = i * math.pi + t * 0.8
        out = Vector((math.cos(turn), math.sin(turn), 0))
        side = Vector((-out.y, out.x, 0))
        radius = 0.013 * (1 - 0.4 * t ** 4)
        mid = axis(h + 0.022) + out * (radius * 0.64)
        tip = axis(h + 0.043) + out * radius
        a = point(axis(h), 2)
        b = point(mid - side * radius * 0.81, 2)
        c = point(mid + out * radius, 3)
        d = point(mid + side * radius * 0.81, 2)
        e = point(tip, 3)
        faces.extend([(a, b, c), (a, c, d), (c, b, e), (c, e, d), (a, d, e, b)])
        f = point(tip - side * 0.0016, 4)
        g = point(tip + side * 0.0016, 4)
        length = 0.06 + 0.03 * math.sin(4 * t)
        end = axis(h + 0.043 + length) + out * (radius + length * (0.32 - 0.19 * t))
        faces.append((f, g, point(end, 4)))

    mesh = bpy.data.meshes.new("Tornado.Wheat")
    try:
        mesh.from_pydata(vertices, [], faces)
        mesh.update()
        mesh.calc_loop_triangles()
        lines = [
            '// Generated in Blender by scripts/blender/tornado_wheat.py. Y up, millimetres, part id.',
            'export const WHEAT_VERTICES = [',
        ]
        for v, part in zip(mesh.vertices, parts):
            x, y, z = [round(k * 1000) for k in v.co]
            lines.append(f'    {x}, {z}, {-y}, {part},')
        lines += ['];', '', 'export const WHEAT_INDICES = [']
        for tri in mesh.loop_triangles:
            lines.append('    ' + ', '.join(map(str, tri.vertices)) + ',')
        lines.append('];')
        Path(path).write_text('\n'.join(lines) + '\n', encoding='utf-8', newline='\n')
        return {'vertices': len(vertices), 'triangles': len(mesh.loop_triangles)}
    finally:
        bpy.data.meshes.remove(mesh)


if __name__ == '__main__':
    bake(sys.argv[sys.argv.index('--') + 1])
