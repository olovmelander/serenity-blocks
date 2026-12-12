"""Wolfhour cottage. Run via Blender MCP with ROOT set to the repo root.
Build a separate editable scene and a compact, indexed mesh in the game camera's
basis. One material index per point keeps the panes responsive to the fire.
"""
import bpy
import json
import random
from math import sin, cos, radians
from pathlib import Path
from mathutils import Vector

root = Path(ROOT)
work = root / 'artifacts/wolfhour'
assets = root / 'src/themes/wolfhour/assets'
work.mkdir(exist_ok=True, parents=True)
assets.mkdir(exist_ok=True, parents=True)
rng = random.Random(747)
# Linear moonlight, plus a separate ember coefficient for the animated panes.
palette = [
    [.009, .012, .023, 0], [.034, .023, .023, 0], [.061, .031, .016, 0],
    [.019, .025, .045, 0], [.035, .047, .082, 0], [.067, .092, .152, 0],
    [.143, .208, .343, 0], [.315, .417, .649, 0], [.46, .562, .83, 0],
    [.035, .011, .004, .93], [.04, .016, .006, .49], [.09, .04, .012, .14],
]
points, faces, tones = [], [], []
def face(tint, *pts):
    base = len(points)
    points.extend(Vector(v) for v in pts)
    tones.extend([tint] * len(pts))
    for k in range(1, len(pts)-1):
        faces.append((base, base + k, base + k + 1))

# Each beam runs from the front left lower corner along three edge vectors.
def beam(origin, along, up, back, colour, top=None, end=None):
    a = Vector(origin)
    u, v, w = Vector(along), Vector(up), Vector(back)
    b, c, d = a+u, a+u+v, a+v
    face(colour, a, b, c, d)
    face(colour, d+w, c+w, b+w, a+w)
    face(top if top is not None else colour, d, c, c+w, d+w)
    face(0, b, a, a+w, b+w)
    for start, sign in ((a, -1), (b, 1)):
        quad = [start, start+w, start+w+v, start+v]
        face(end if end is not None else colour, *(quad if sign == 1 else quad[::-1]))

def box(x, y, z, width, height, depth, colour, top=None, end=None):
    beam((x,y,z), (width,0,0), (0,height,0), (0,0,-depth), colour, top, end)

# Hewn logs, dovetailed at the corners, over a buried stone footing.
box(-10.2,-1.7,.1,20.4,2.4,19.5,3,5,4)
for i in range(11):
    y = .4+i*.86
    box(-10.7,y,.35,21.4,.85,1.05,1+(i%2),4,5)
    box(9,y,.69,1,.85,20,2,4,3+(i%2))
    box(-10,y,.15,1,.85,20,1,3)
    box(-10,y,-18.5,20,.85,1,1,4,3)
for z in [0,-19.5]:
    face(1, (-10,9.7,z), (10,9.7,z), (0,18.3,z))
for i in range(10):
    reach = 9.65-i*.98
    box(-reach,9.75+.82*i,.15,reach*2,.815,.18,i%2)

# Ridge beam, barge boards, shadow under the eaves and a layered, sagging cap of snow.
for sign in [-1,1]:
    def slope(a, b, y, thick, z, length, colour, top):
        beam((sign*a,18-.795*a+y,z), (sign*(b-a),-.795*(b-a),0),
             (0,thick,0),(0,0,-length), colour, top, colour)
    slope(0,12,-.57,.96,2.1,23,0,4)
    slope(0,12.25,.25,1.34,2.42,23.5,7,6 if sign>0 else 8)
    slope(0,12.25,1.53,.28,2.48,23.56,8,7)
    for i in range(10):
        z = 2.4 - i*2.35
        box(sign*12.05-.33,8.83+rng.uniform(-.32,0),z,.73,1.33,2.38,6,7,7)
        if i%2 == 0:
            x = sign*12.21
            face(6,(x,9.05,z),(x,8.9,z-1.1),(x,7.35+rng.random(),z-.4))
box(-.52,19.34,2.56,1.04,.68,23.8,7,8,8)

# Stone chimney and its overhanging cap. The profile of the flue is visible above the roof.
for i in range(6):
    box(4.4,14+i*1.35,-7.3,2.42,1.33,2.65,3+(i%2),5,3)
box(3.96,21.75,-6.9,3.3,.77,3.52,0,6,4)
box(3.91,22.51,-6.86,3.38,.54,3.61,7,8,6)

# Door, lintel and snow-covered steps.
box(1.46,0,.62,5.48,8.49,.62,0,4)
box(2.07,.3,.81,4.2,7.71,.4,3,4)
for y in [2.4,6.6]:
    box(2.12,y,.92,3.8,.26,.23,1)
box(5.41,3.74,1.12,.39,.39,.27,11)
for i in range(3):
    box(.6+i*.31,-.85+i*.48,4.6-i*1.25,7.1-i*.62,.5,1.5,4,7)
box(1.09,8.24,2.83,6.23,.56,2.79,1,6)
box(1.02,8.75,2.92,6.35,.42,2.9,7,7)
for x in [1.32,6.65]:
    box(x,.52,2.57,.47,7.82,.5,1,4)
# Deep oak reveals and four individually lit panes. The small loft and side
# windows are dimmer so that the eye goes to the fire on the ground floor.
def window(x,y,z,w,h,side=False):
    def trim(u,v,d,a,b,colour):
        if side:
            box(x+d-.32,y+v,z-u,.32,b,a,colour,colour,colour)
        else:
            box(x+u,y+v,z+d,a,b,.32,colour,colour)
    trim(-w*.5-.51,-h*.5-.46,.36,w+1.02,h+.92,0)
    for i in range(2):
        for j in range(2):
            trim(-w*.5+i*(w*.5+.15),-h*.5+j*(h*.5+.15),.53,
                 w*.5-.15,h*.5-.15,10 if side or y>10 else 9)
    trim(-w*.5-.92,-h*.5-.71,1,w+1.84,.6,6)
    trim(-w*.5-.69,h*.5+.27,.86,w+1.38,.39,3)
window(-4.42,4.72,.35,4.83,4.22)
window(0,12.56,.16,2.26,2.1)
window(10,4.73,-10.4,4.28,3.83,True)

# A split rail follows the short path into the trees.
for i in range(5):
    box(-33+5*i,-1.75,1.75,.65,5,1,3,7,4)
for h in [.42,2.2]:
    box(-33,h,1.66,20.6,.47,.68,3,7,3)
box(-33,2.66,1.7,20.6,.27,.76,7,7)

# Orthographic three-quarter view. The camera sees the front and right walls.
c, s = cos(radians(29)), sin(radians(29))
def project(p):
    x,y,z = p
    near = x*s+z*c
    return (c*x-s*z-3.3, y*.9968-near*.08, y*.08+near*.9968)
def xyz(p):
    return [round(v*100) for v in project(p)]

scene = bpy.data.scenes.new('Wolfhour • Pine clearing')
mesh = bpy.data.meshes.new('Rough pine, stone, glass and roof snow')
mesh.from_pydata([(.31*p.x,-.31*p.z,.31*p.y) for p in points], [], faces)
mesh.update()
obj = bpy.data.objects.new('Winter cottage',mesh)
scene.collection.objects.link(obj)
for i,(r,g,b,fire) in enumerate(palette):
    mat = bpy.data.materials.new('Cabin finish %02d' % i)
    mat.diffuse_color = (r,g,b,1)
    if fire:
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Emission Color'].default_value=(1,.4,.11,1)
        bsdf.inputs['Emission Strength'].default_value=fire*3.2
    mesh.materials.append(mat)
for poly in mesh.polygons:
    poly.material_index=tones[poly.vertices[0]]
bpy.data.libraries.write(str(work / 'Winter Cottage.blend'), {scene}, compress=True)
data = dict(position=[n for p in points for n in xyz(p)],
            index=[i for tri in faces for i in tri], finish=tones, palette=palette,
            hearth=xyz((-4.42,4.72,.91)), chimney=xyz((5.64,23.05,-8.6)))
out = assets / 'cottage.json'
out.write_text(json.dumps(data,separators=(',',':'))+'\n')
result = dict(verts=len(points),triangles=len(faces),size=out.stat().st_size,
              scene=scene.name,hearth=data['hearth'],chimney=data['chimney'])
