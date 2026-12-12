"""Build the Cosmic Noir light station in Blender from the repo root.

blender --background --factory-startup --python scripts/blender/cosmic_noir_beacon.py

All dimensions are in the lamp's frame. Only a temporary mesh is created. Blender
triangulates, splits the hard normals and bakes a cosine-weighted cavity map.
The game draws the whole assembly, including the moving shutters, in one draw.
"""

from base64 import b64encode
from math import cos, sin, sqrt, tau, pi
from pathlib import Path
import json
import struct

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


# Material numbers shared with cosmic-noir-beacon.js
IRON, PAINT, CAP, STONE, GLASS, LENS, SHUTTER, BRASS, OAK = range(9)
UP = Vector((0, 0, 1))


def radial(angle):
    return Vector((cos(angle), sin(angle), 0))


def station():
    verts, faces, kinds = [], [], []

    def stitch(rings, kind, close=False, caps=False):
        first, count = len(verts), len(rings[0])
        for ring in rings:
            verts.extend(ring)
        for i in range(len(rings) if close else len(rings) - 1):
            a = first + i * count
            b = first + ((i + 1) % len(rings)) * count
            for j in range(count):
                k = (j + 1) % count
                faces.append((a+j, a+k, b+k, b+j))
        if caps:
            faces.extend((tuple(reversed(range(first, first+count))),
                          tuple(range(len(verts)-count, len(verts)))))
        kinds.extend([kind] * (len(faces) - len(kinds)))

    def lathe(profile, kind=IRON, sides=36, close=False, caps=False):
        circle = [radial(tau * i / sides) for i in range(sides)]
        stitch([[p*r + UP*h for p in circle] for h, r in profile], kind, close, caps)

    def collar(h, r, depth, width, kind=IRON, sides=32):
        b = min(width, depth)*0.22
        lathe([(h, r-width), (h, r-b), (h+b, r), (h+depth-b, r),
               (h+depth, r-b), (h+depth, r-width)], kind, sides, True)

    def rod(a, b, r, kind=IRON, sides=5):
        w = (b-a).normalized()
        u = w.orthogonal().normalized()*r
        v = w.cross(u)
        circle = [u*cos(i*tau/sides)+v*sin(i*tau/sides) for i in range(sides)]
        stitch([[p+c for c in circle] for p in (a, b)], kind, caps=True)

    def box(p, x, y, z, kind=IRON):
        stitch([[p+v-x-y, p+v+x-y, p+v+x+y, p+v-x+y] for v in (-z, z)], kind, caps=True)

    # A battered masonry shaft. Sunken joints in the two stone belts under
    # the corbel and the black coping are large enough to catch a specular edge.
    def radius(h):
        d = min(1, max(0, (-3.3-h)/5.4))
        return 0.98 + 0.74*d*(0.55 + 0.45*d)

    lathe([(h, radius(h)) for h in [-8.44, -7.5, -6.5, -5.5, -4.5, -3.3]], PAINT)
    collar(-8.27, 1.76, .115, .18, STONE)
    collar(-8.16, 1.69, .044, .12)
    collar(-3.48, 1.08, .1, .14, STONE)
    lathe([(-3.4, .99), (-3.27, 1.08), (-3.17, 1.04), (-2.85, 1.04),
           (-2.58, 1.17), (-2.28, 1.42), (-2.13, 1.71), (-2, 1.73)], STONE)
    collar(-3.33, 1.16, .08, .18)
    collar(-2.87, 1.13, .07, .16)
    collar(-2.2, 1.89, .115, .4)
    lathe([(-2.12, 1.91), (-2.07, 2.035), (-1.94, 2.035), (-1.9, 1.985)], IRON, caps=True)
    collar(-1.99, 2.063, .04, .08, BRASS)
    # Cantilevers and cast-iron balustrade.
    for i in range(18):
        v = radial((i+.5)*tau/18)
        rod(v*1.03-UP*3.18, v*1.875-UP*2.087, .055)
        rod(v*1.34-UP*2.75, v*1.45-UP*2.22, .029)
        rod(v*1.95-UP*1.93, v*1.95-UP*1.17, .024)
        rod(v*1.95-UP*1.93, v*1.95-UP*1.78, .046)
        rod(v*1.95-UP*1.23, v*1.95-UP*1.145, .043, BRASS)
    for h, r in [(-1.16, .032), (-1.51, .017), (-1.79, .015)]:
        lathe([(h-r, 1.95), (h, 1.95+r), (h+r, 1.95), (h, 1.95-r)], IRON, 54, True)

    # Recessed, arched casements on a spiral stair. Their axes follow the
    # batter of the wall. The tall door has a fanlight, panels and a landing.
    def casement(angle, sill, width, height, door=False):
        v = radial(angle)
        x = UP.cross(v)
        def at(a, h, out=0):
            return v*(radius(sill+h)+out)+UP*(sill+h)+x*a
        def slab(a, h, w, rise, face, thick, kind):
            box(at(a, h, face), x*w, -v*thick,
                at(0, h+rise)-at(0, h), kind)

        slab(0, height/2, width+.071, height/2, .002, .094, STONE)
        slab(0, height/2, width+.033, height/2, .099, .016, IRON)
        slab(0, height/2, width, height/2, .117, .008, OAK if door else GLASS)
        slab(0, 0, width+.128, .043, .048, .17, STONE)
        for j in range(8):
            a = (j+.5)*pi/8
            n = x*cos(a)+UP*sin(a)
            corner = at(0, height, .026)+n*(width+.004)
            box(corner, n*.072, v*.113, n.cross(v)*(.215*width), STONE)
        rod(at(0, height, -.03), at(0, height, .117), width-.024, GLASS, 16)
        slab(0, height, width+.037, .017, .146, .023, IRON)
        if door:
            for a in [-.105, .105]:
                for h in [.23, .62]:
                    slab(a, h, .081, .155, .13, .012, IRON)
            rod(at(.14, .38, .13), at(.14, .38, .21), .029, BRASS)
            for i in range(4):
                slab(0, -.048-i*.112, .412, .059, .19+i*.142, .23, STONE)
        else:
            slab(0, height*.52, width, .015, .141, .017, IRON)
        slab(0, height/2, .016, height/2+width, .142, .018, IRON)
    casement(-1.81, -8.12, .219, .84, True)
    casement(-1.02, -6.86, .136, .422)
    casement(-1.86, -5.74, .155, .468)
    casement(-1.29, -4.21, .134, .382)
    # A drain pipe bends into the gallery. The storm ladder and wall anchors
    # sit just inside the opposite silhouette.
    for a in [-.43, -2.72, -2.54]:
        v = radial(a)
        for i in range(5):
            h = -8.2+i
            rod(v*(radius(h)+.07)+UP*h, v*(radius(h+1)+.07)+UP*(h+1), .025)
            rod(v*radius(h)+UP*h, v*(radius(h)+.11)+UP*h, .044)
    for i in range(22):
        h = -8.05+i*.222
        rod(radial(-2.72)*(radius(h)+.07)+UP*h, radial(-2.54)*(radius(h)+.07)+UP*h, .017)

    # Drum, ribs of the Fresnel optic, rotating shutters and astragals.
    lathe([(-1.93, 1.36), (-1.78, 1.36), (-1.71, 1.28), (-1.16, 1.28)], IRON, caps=True)
    collar(-1.73, 1.34, .06, .12, BRASS)
    collar(-1.26, 1.375, .11, .23)
    collar(-1.15, 1.326, .045, .12, BRASS)
    lathe([(-1.18, .41), (-.94, .36), (-.89, .59), (-.805, .59)], BRASS, 24, caps=True)
    optics = []
    for i in range(13):
        h = (i-6)*.123
        r = .61 - abs(i-6)**2*.0048
        optics.extend([(h-.06, r-.055), (h-.029, r), (h+.059, r-.041)])
    lathe(optics, LENS, 24, caps=True)
    for h in [-.82, -.41, .395, .789]:
        collar(h, .641, .037, .19, BRASS, 24)
    for j in range(16):
        v = radial((j+.5)*tau/16)
        # One pitch wide here, the vertex shader opens it around its leading edge.
        box(v*1.25, UP.cross(v)*.242, -v*.024, UP*1.14, SHUTTER)
    for i in range(8):
        v = radial(i*tau/8)
        rod(v*1.32-UP*1.15, v*1.32+UP*1.16, .025)
    collar(1.09, 1.37, .1, .22)
    lathe([(1.15, 1.34), (1.24, 1.59), (1.31, 1.59), (1.38, 1.43)], IRON, caps=True)
    collar(1.275, 1.61, .04, .09, BRASS)
    # Standing seams, ventilator and weathercock.
    roof = [(1.34, 1.5), (1.49, 1.27), (1.81, .969), (2.03, .634), (2.16, .254)]
    lathe(roof, CAP)
    for j in range(14):
        v = radial(tau*j/14)
        line = [v*(r+.01)+UP*h for h, r in roof]
        for a,b in zip(line, line[1:]):
            rod(a, b, .028, BRASS, 5)
    lathe([(2.12, .31), (2.18, .32), (2.21, .229), (2.46, .229),
           (2.47, .31), (2.52, .31), (2.68, .06)], IRON, 20, caps=True)
    for h in [2.26, 2.34, 2.42]:
        collar(h, .25, .03, .055, BRASS, 20)
    rod(UP*2.6, UP*3.5, .026, BRASS, 8)
    lathe([(2.68, .05), (2.77, .135), (2.84, .135), (2.93, .05)], BRASS, 12)
    v = radial(.32)
    rod(UP*3.15-v*.47, UP*3.15+v*.54, .02)
    box(UP*3.15-v*.37, v*.14, UP.cross(v)*.025, UP*.11)
    for d in (-1, 1):
        rod(UP*3.15+v*.55, UP*(3.15+d*.08)+v*.375, .023)
    return verts, faces, kinds


def bake(destination):
    points, faces, kinds = station()
    mesh = bpy.data.meshes.new("Noir | last light")
    try:
        mesh.from_pydata(points, [], faces)
        for poly, kind in zip(mesh.polygons, kinds):
            poly.material_index = kind
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            e.smooth = e.calc_face_angle(pi) < .68
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        mesh.calc_loop_triangles()
        bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                  [list(p.vertices) for p in mesh.polygons])
        lut, vertices, triangles = {}, bytearray(), bytearray()
        for tri in mesh.loop_triangles:
            kind = mesh.polygons[tri.polygon_index].material_index
            for loop in tri.loops:
                vertex = mesh.loops[loop].vertex_index
                n = mesh.corner_normals[loop].vector.copy()
                key = (vertex, kind, n.to_tuple(3))
                if key not in lut:
                    p = mesh.vertices[vertex].co.copy()
                    u = n.orthogonal().normalized()
                    v = n.cross(u)
                    blocked = 0
                    for i in range(12):
                        r, a = sqrt((i+.5)/12), i*2.39996323
                        d = u*(r*cos(a))+v*(r*sin(a))+n*sqrt(1-r*r)
                        hit = bvh.ray_cast(p+n*.011, d, .86)[3]
                        if hit is not None:
                            blocked += (1-hit/.86)/12
                    lut[key] = len(lut)
                    # Blender z-up to Three y-up, six bytes of position,
                    # three of normal, the material and visibility.
                    vertices.extend(struct.pack('<hhhbbbBB',
                        *(round(x*3200) for x in (p.x, p.z, -p.y)),
                        *(round(x*127) for x in (n.x, n.z, -n.y)),
                        kind, round(255*(1-min(1, blocked)))))
                triangles.extend(struct.pack('<H', lut[key]))
        data = dict(vertices=b64encode(vertices).decode(), indices=b64encode(triangles).decode())
        destination.parent.mkdir(exist_ok=True, parents=True)
        destination.write_text(json.dumps(data, separators=(',', ':'))+'\n', encoding='ascii')
        return dict(vertices=len(lut), triangles=len(triangles)//6, bytes=destination.stat().st_size)
    finally:
        bpy.data.meshes.remove(mesh)


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    print(bake(root / 'src/themes/cosmic-noir/assets/beacon.json'))
