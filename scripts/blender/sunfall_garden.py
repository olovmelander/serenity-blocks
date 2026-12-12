"""Sunfall's hanging gardens and flowstone. Run in Blender's Python environment.

blender --background --factory-startup --python scripts/blender/sunfall_garden.py

The meshes are in game axes (+Y up). Blender triangulates the folded surfaces and
computes smooth normals. Only temporary, unlinked meshes are made. The small kit
travels as indexed, quantized arrays with the lazy theme chunk. No scene changes.
"""
import json
from math import cos, sin, pi
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector


class Surface:
    def __init__(self):
        self.points = []
        self.paint = []
        self.faces = []

    def grid(self, length, width, sample, wrap=False):
        start = len(self.points)
        stride = width if wrap else width + 1
        for i in range(length + 1):
            for j in range(stride):
                point, paint = sample(i / length, j / width)
                self.points.append(point)
                self.paint.extend(round(v * 1000) for v in paint)
                if i < length and j < width:
                    a = start + i * stride + j
                    b = start + i * stride + (j + 1) % stride
                    self.faces.append((a, a + stride, b + stride, b))

    def export(self, name):
        mesh = bpy.data.meshes.new("Sunfall " + name)
        try:
            mesh.from_pydata(self.points, [], self.faces)
            mesh.update()
            mesh.calc_loop_triangles()
            return dict(
                p=[round(x * 10000) for v in mesh.vertices for x in v.co],
                n=[round(x * 127) for v in mesh.vertices for x in v.normal],
                uv=self.paint,
                i=[i for f in mesh.loop_triangles for i in f.vertices],
            )
        finally:
            bpy.data.meshes.remove(mesh)


def fern():
    """Swept rachis with alternating, folded pinnae, the tip a single lance."""
    mesh = Surface()

    def stem(t):
        return Vector((0.94*t, 0.62*t - 0.81*t*t, 0.10*sin(t*4)))

    def rib(t, u):
        return stem(t) + Vector((0, (u-0.5)*(0.021-0.017*t), 0)), (u, t)

    mesh.grid(20, 1, rib)
    for k in range(29):
        side = 1 if k % 2 else -1
        base = 0.046 + k * 0.031
        size = 0.217 * (1 - base**1.7)**0.7 * (0.72 + 0.28*sin(base*5 + 0.2))
        reach = Vector((0.33 + base*0.68, 0.25*sin(8*base)-base*0.19, side*0.86))
        across = Vector((-0.41*side, 0.91, 0.15))

        def leaflet(t, u):
            x = 2*u - 1
            arc = sin(t*pi)
            p = stem(base) + size*(reach*t + Vector((0.1*arc, 0.19*arc-0.24*t*t, 0.0)))
            p += 0.025*(0.06 + arc**0.72)*(across*x + Vector((0, 0, (1-abs(x))*0.36)))
            return p, (u, 0.45*t+0.55*base)

        mesh.grid(4, 2, leaflet)
    return mesh


def blade():
    """Undulate bird's-nest fern blade with a raised vein and turned edges."""
    mesh = Surface()

    def section(t, u):
        x = 2*u-1
        a = sin(t*pi)**0.73
        side = x * (0.009 + 0.104*a) * (1 + 0.075*cos(t*42 + 2*x))
        return (t*0.88, 0.92*t-0.95*t*t+side*0.85,
                0.09*sin(4*t)+side*(0.33-0.64*t) + a*(0.04*abs(x)+0.02*sin(31*t)*x*x)), (u, t)

    mesh.grid(16, 4, section)
    return mesh


def orchid():
    """Three sepals behind two broad wings, a curled lip and a golden column."""
    mesh = Surface()
    for a, reach, width, z, band in [
        (1.51, 0.49, 0.145, -0.035, 0), (3.99, 0.44, 0.133, -0.06, 0),
        (5.39, 0.42, 0.123, -0.06, 0), (2.78, 0.51, 0.223, 0.01, 0),
        (0.32, 0.50, 0.224, 0.01, 0), (4.72, 0.33, 0.119, 0.09, 2),
        (1.48, 0.119, 0.057, 0.15, 4),
    ]:
        def petal(t, u):
            x = 2*u - 1
            s = (sin(t*pi)**0.54 + 0.03) * (0.68 + 0.52*t)
            q = width*s*x
            r = reach*t
            h = z + (1-x*x)*s*0.048 + 0.103*t**3 + 0.022*x*sin(8*t+a)
            if band == 2:
                h += 0.097*sin(5*t) + x*x*s*0.11
            return (r*cos(a)-q*sin(a), r*sin(a)+q*cos(a), h), (u, t+band)

        mesh.grid(7, 4, petal)
    return mesh


def curtain():
    """An asymmetric flowstone apron, with six fluted pendants sharing its root."""
    mesh = Surface()
    rng = Random(7833)
    for x, z, length, width in [(0, 0, 0.67, 0.47), (-0.29, 0.02, 0.53, 0.24),
                                (0.31, 0.014, 0.42, 0.22), (-0.11, 0.11, 1, 0.209),
                                (0.131, 0.2, 0.76, 0.137), (-0.31, 0.11, 0.68, 0.108),
                                (0.245, 0.15, 0.57, 0.106)]:
        phase = rng.random()*pi*2

        def flute(t, u):
            a = u*2*pi + 0.11*sin(t*7+phase)
            profile = (1-t)**0.68 * (0.6 + 0.65*(1-t)**5) + 0.012
            fold = 1+0.21*sin(a*5+phase)+0.11*cos(a*3+phase)+0.07*cos(a*9+phase)
            r = width*fold*profile*(1+0.087*cos(t*17+phase+a))
            return (x + cos(a)*r + 0.041*sin(phase+t*4),
                    -length*t - 0.018*cos(a*3)*profile, z + sin(a)*r*0.74), (fold/1.5, t)

        mesh.grid(9, 14 if width > 0.2 else 9, flute, True)
    return mesh


def swallowtail():
    """Mirrored wing fans, narrow tails and a spindle. Local Y points forward."""
    mesh = Surface()
    for side in (-1, 1):
        for band, outline in [
            (0, [(0.064, 0.19), (0.32, 0.44), (0.52, 0.49), (0.55, 0.44),
                 (0.5, 0.31), (0.49, 0.22), (0.43, 0.12), (0.4, 0.055),
                 (0.32, -0.02), (0.22, -0.08), (0.078, -0.11)]),
            (2, [(0.31, 0.0), (0.405, -0.055), (0.36, -0.14), (0.37, -0.17),
                 (0.31, -0.205), (0.29, -0.26), (0.278, -0.44), (0.21, -0.28),
                 (0.16, -0.30), (0.088, -0.25), (0.04, -0.17)]),
        ]:
            def fan(t, u):
                x, y = outline[round(u*(len(outline)-1))]
                r = 0.06 + t*0.94
                return (side*(0.012+r*x), y*r + (1-r)*(0.046-0.048*band),
                        0.04*sin(t*pi) - 0.015*band), (t, u+band)

            mesh.grid(4, len(outline)-1, fan)

    def body(t, u):
        r = 0.036*(0.1+sin(pi*t)**0.55)
        return (r*cos(u*2*pi), (t-0.5)*0.54, r*sin(u*2*pi)), (0, 4)

    mesh.grid(6, 6, body, True)
    return mesh


def bake(destination):
    kit = {fn.__name__: fn().export(fn.__name__) for fn in (fern, blade, orchid, curtain, swallowtail)}
    Path(destination).write_text(json.dumps(kit, separators=(',', ':'))+'\n', encoding='utf8')
    return {name: len(m["i"])//3 for name, m in kit.items()}


if __name__ == "__main__":
    bake(Path(__file__).resolve().parents[2] / "src/themes/sunfall/assets/garden.json")
