"""Vesper Chrysalis • swallowtail, cut-glass valves and their performance.

Run from Blender MCP with an interactive Blender window. This makes its own
scene. Pass ROOT (repo path) and optionally DEST (asset folder) in globals.
cut.json is the rest cut exported by
scripts/blender/vesper-cut.mjs. XY is the dorsal view, nose up, +Z to camera.
The game replays the evaluated armature directly, including tip lag. One shared
palette of affine transforms drives the skin and the scale emitters.
"""
import json
from math import sin, cos, pi, tau, exp, atan2, radians
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion

root = Path(ROOT)
work = root / '.artifacts/vesper'
dest = Path(globals().get('DEST', root / 'src/themes/vesper-chrysalis/assets'))
dest.mkdir(parents=True, exist_ok=True)
cut = json.loads((work / 'cut.json').read_text())
scene = bpy.data.scenes.new('Vesper stage')
original = bpy.context.window.scene
bpy.context.window.scene = scene
assert len(scene.objects) == 0, 'Use an empty stage'
scene.name = 'Vesper • The first flight'
scene.render.fps = 24
scene.frame_start, scene.frame_end = 1, 216
rig = bpy.data.objects.new('Vesper • eclosion', bpy.data.armatures.new('Hinges'))
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
joints = []


def bone(name, head, size, parent=None):
    e = rig.data.edit_bones.new(name)
    e.head, e.tail = head, Vector(head) + Vector((0, size, 0))
    if parent:
        e.parent = rig.data.edit_bones[parent]
    joints.append(name)


bone('Thorax', (0, 0, 0), .22)
bone('Abdomen', (0, -.065, 0), -.34, 'Thorax')
for s in (-1, 1):
    for lobe, y in [('Fore', .054), ('Hind', -.035)]:
        k = lobe + ('.L' if s < 0 else '.R')
        bone(k, (s*.034, y, 0), .17, 'Thorax')
        bone('Flex'+k, (s*.42, y, 0), .14, k)
    bone('Feel'+str(s), (s*.018, .168, 0), .13, 'Thorax')
    bone('Tarsi'+str(s), (s*.02, 0, 0), .08, 'Thorax')
panels = len(joints)
bone('Silk', (0, 0, 0), 1)
for i in range(6):
    bone('Valve'+str(i), (0, -1.32, 0), 1, 'Silk')
bpy.ops.object.mode_set(mode='OBJECT')

# An indexed, continuous membrane. Both fans wrap their leading and trailing
# edges back to the hinge. Scallops mark the ends of the radial veins.
points, faces, paint, skin = [], [], [], []
emitters = []


def point(p, u, v, part, bone_a, bone_b=None, blend=0):
    i = len(points)
    points.append(p)
    paint.append((u, v, part))
    skin.append((joints.index(bone_a), joints.index(bone_b or bone_a), blend))
    return i


def bridge(a, b, closed=True):
    for i in range(len(a) if closed else len(a)-1):
        j = (i+1) % len(a)
        faces.append((a[i], b[i], b[j], a[j]))


def bezier(a, b, c, d, t):
    r = 1-t
    return a*r**3 + b*3*t*r*r + c*3*t*t*r + d*t**3


for s in (-1, 1):
    for part, lobe, segments in [(0, 'Fore', 56), (1, 'Hind', 72)]:
        name = lobe + ('.L' if s < 0 else '.R')
        y0 = .054 if not part else -.035
        previous = None
        for i in range(segments+1):
            u = i/segments
            if not part:
                # A recurved costal tip, a long convex bow, then a soft elbow.
                theta = bezier(1.37, .82, .31, -.33, u)
                length = bezier(.21, 1.7, 1.18, .34, u)
                length += .15*exp(-((u-.39)/.106)**2)
                length *= 1 - .047*sin(pi*u*10)**2 * min(1, max(0, (u-.39)*9))
            else:
                theta = bezier(.34, -.22, -1.25, -1.54, u)
                length = bezier(.27, 1.0, .73, .24, u)
                length += .048*cos(tau*u*9)
                length += .36*exp(-((u-.667)/.033)**2)+.087*exp(-((u-.793)/.03)**2)
            line = []
            for j in range(10):
                v = .018 + .982*j/9
                a = theta + .074*(1-v)*sin(pi*u)
                x = .034 + length*v*cos(a)
                y = y0 + length*v*sin(a)
                z = (.043 if not part else -.019) + .098*sin(pi*v)*sin(pi*u)
                z += v*v*(.05*cos(u*5) + .009*cos(tau*u*(9 if part else 10)))
                weight = min(1, max(0, (x-.31)/.36))
                line.append(point((s*x, y, z), u, v, part, name, 'Flex'+name, weight))
            if previous:
                bridge(previous, line, False)
            if i == (48 if part else 22):
                emitters.append(line[-1])
            previous = line


def tube(path, radius, sides, part, bind):
    last = None
    for j, p in enumerate(path):
        axis = (Vector(path[min(j+1,len(path)-1)])-Vector(path[max(0,j-1)])).normalized()
        a = axis.cross(Vector((0, 0, 1))).normalized()
        b = a.cross(axis)
        row = []
        for i in range(sides):
            ang = tau*i/sides
            q = Vector(p) + radius[j]*(a*cos(ang)+b*sin(ang))
            row.append(point(tuple(q), i/sides, j/(len(path)-1), part, bind))
        if last:
            bridge(last, row)
        else:
            faces.append(tuple(reversed(row)))
        last = row
    faces.append(tuple(last))


def oval(p, r, part, bind, n=10):
    rows = 8
    tube([(p[0],p[1]-r*cos(pi*i/rows),p[2]) for i in range(rows+1)],
         [r*max(.015, sin(pi*i/rows)) for i in range(rows+1)], n, part, bind)


tube([(0,y,.033) for y in [-.11,-.075,-.02,.051,.097,.14]],
     [.012,.044,.065,.067,.053,.014], 14, 2, 'Thorax')
tube([(0,-.055-i*.017,.028-.044*(i/23)**2) for i in range(24)],
     [(.042-.023*(i/23)**2)*(.88+.12*sin(i*tau/3)) if i<23 else .002 for i in range(24)], 10, 3, 'Abdomen')
oval((0,.148,.037), .054, 2, 'Thorax')
for s in (-1,1):
    oval((s*.043,.16,.059),.026,4,'Thorax')
    oval((s*.051,.171,.077),.009,5,'Thorax',6)
    antenna = [(s*(.016+.21*(1-cos(t*1.41))), .18+.29*sin(t*1.74), .041+.13*t)
               for t in (i/20 for i in range(21))]
    tube(antenna,[.005*(1-.46*i/20) for i in range(21)],6,5,'Feel'+str(s))
    oval(antenna[-1],.012,5,'Feel'+str(s),6)
    for i in range(3):
        y = .068 - i*.061
        tube([(s*.022,y,.005),(s*.084,y*1.5,-.05),(s*.145,y*2.15-.04,-.11),
              (s*.157,y*2.9-.062,-.24),(s*.14,y*2.8-.071,-.26)],
             [.012,.009,.007,.004,.002],5,4,'Tarsi'+str(s))


def make_skin(name, xyz, polygons, weights):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(xyz, [], polygons)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    groups = [obj.vertex_groups.new(name=j) for j in joints]
    for i,(a,b,w) in enumerate(weights):
        if w < 1:
            groups[a].add([i], 1-w, 'REPLACE')
        if w > 0:
            groups[b].add([i], w, 'REPLACE')
    obj.modifiers.new('Flight', 'ARMATURE').object = rig
    return obj


butterfly = make_skin('Vesper • silk swallowtail',points,faces,skin)
uv = butterfly.data.uv_layers.new(name='Vein coordinates')
for loop in butterfly.data.loops:
    uv.data[loop.index].uv = paint[loop.vertex_index][:2]
for name, color in [('Morpho',(.01,.68,.86,1)),('Peacock',(.33,.09,.78,1)),
                    ('Velvet',(.048,.026,.067,1)),('Gilt',(.98,.57,.11,1))]:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    butterfly.data.materials.append(mat)
for f in butterfly.data.polygons:
    kind = paint[f.vertices[0]][2]
    f.material_index = kind if kind < 2 else (3 if kind == 5 else 2)
    f.use_smooth = True

# The existing jewel is the rest mesh. Bind whole facets to six valves, and
# keep every little gold rivet on the same panel as its centre.
shell_pos = [tuple(cut['xyz'][i:i+3]) for i in range(0,len(cut['xyz']),3)]
shell_skin, shell_faces, valves = [], [], []
start = next(i for i in range(len(shell_pos)) if cut['id'][4*i+1] == 1)
for i in range(0, len(shell_pos), 3):
    p = sum((Vector(v) for v in shell_pos[i:i+3]), Vector()) / 3
    kind, bead = cut['id'][4*i+1:4*i+3]
    if kind == 1:
        first = i - (i-start)%24
        p = sum((Vector(v) for v in shell_pos[first:first+24]), Vector()) / 24
    angle = atan2(p.z,p.x)
    index = 0 if kind == 2 else 1 + int((angle%tau)/(tau/6))
    valves.append(index)
    shell_skin.extend([(panels+index,0,0)]*3)
    shell_faces.append((i,i+1,i+2))
shell = make_skin('Vesper • six valves',shell_pos,shell_faces,shell_skin)
shell.data.materials.append(butterfly.data.materials[1])
shell.data.materials.append(butterfly.data.materials[3])
for f in shell.data.polygons:
    f.material_index = int(cut['id'][12*f.index+1] == 1)


def key(name, frame, axis, degrees, sweep=0):
    p = rig.pose.bones[name]
    p.rotation_mode = 'QUATERNION'
    p.rotation_quaternion = Quaternion(axis, radians(degrees)) @ Quaternion((0,0,1), radians(sweep))
    p.keyframe_insert('rotation_quaternion', frame=frame)


# Fold, press, struggle free, fan open, two progressively smaller drying
# strokes, then a cyclic beat. The trailing edge reverses after the costa.
for frame, fore, hind, bend, tuck in [
    (1,69,75,8,1), (12,50,68,16,.91), (24,69,75,8,1),
    (36,66,74,7,.98), (44,59,72,8,.95), (51,68,75,6,1),
    (64,47,63,14,.79), (78,14,32,17,.43), (92,-7,4,8,.08),
    (100,7,-4,-10,0), (111,36,23,-12,.05), (124,2,12,10,0),
    (132,-8,-4,4,0), (142,18,8,-9,0), (152,4,12,7,0),
    (160,8,5,-2,0), (166,54,39,-17,.08), (172,63,66,3,.1),
    (176,31,53,22,.05), (180,-12,6,21,0), (184,-29,-24,5,0),
    (189,2,-14,-13,0), (196,52,36,-18,.08), (200,63,66,3,.1)
]:
    for s in (-1,1):
        for lobe, angle in [('Fore',fore),('Hind',hind)]:
            k = lobe + ('.L' if s < 0 else '.R')
            key(k,frame,(0,1,0),-s*angle,-s*tuck*(51 if lobe=='Fore' else 17))
            key('Flex'+k,frame,(0,1,0),-s*bend)
        key('Feel'+str(s),frame,(1,0,0),-tuck*21, s*(tuck*15+fore*.09))
        key('Tarsi'+str(s),frame,(1,0,0),-32*tuck-fore*.27, -s*tuck*23)
    key('Abdomen',frame,(1,0,0),-23*tuck-fore*.12)

for i in range(6):
    a = tau*(i+.5)/6
    axis = (-sin(a), 0, cos(a))
    for frame, angle in [(24,0),(33+i%3,2),(39+i%3,12),(50+i%3,39+i%3*3),(61,31),(73,35)]:
        key('Valve'+str(i),frame,axis,angle)
for frame, size in [(1,1),(73,1),(99,.001),(155,1)]:
    p = rig.pose.bones['Silk']
    p.scale = (size,)*3
    p.keyframe_insert('scale', frame=frame)

# In Blender, show how the animal fits the jewel and leaves it. In play
# the equivalent root motion follows the actual silk, camera and available sky.
for frame, scale, at in [(1,(4,6,2),(0,-5,0)), (40,(4,6,2),(0,-5,0)),
                         (64,(5,7,4),(0,-6,9)), (96,(13,13,13),(0,-6,16)),
                         (160,(14,14,14),(0,-6,17)), (184,(14,14,14),(6,-3,20)),
                         (200,(14,14,14),(20,2,28))]:
    p = rig.pose.bones['Thorax']
    p.scale, p.location = scale, at
    p.keyframe_insert('scale', frame=frame)
    p.keyframe_insert('location', frame=frame)

for f, name in [(1,'Fold'),(12,'Test shell'),(24,'Split'),(64,'Emerge'),(92,'Unfurl'),
                (111,'Dry'),(160,'Leap'),(172,'Upstroke'),(184,'Downstroke'),(200,'Glide')]:
    scene.timeline_markers.new(name, frame=f)


def pack(matrix):
    return [round(10000*c) for row in list(matrix)[:3] for c in row]


def bake(frame, first, last):
    scene.frame_set(frame)
    evaluated = rig.evaluated_get(bpy.context.evaluated_depsgraph_get())
    base = evaluated.pose.bones[joints[first]].matrix.inverted()
    return [v for name in joints[first:last] for v in pack(
        base @ evaluated.pose.bones[name].matrix @ rig.data.bones[name].matrix_local.inverted())]


# Keep only indexed triangles, two joint influences, vein coordinates and
# the local-space deformation palette. Quantisation is 1/10000 in wing units.
butterfly.data.calc_loop_triangles()
data = dict(
    joints=joints[:panels], tips=emitters, valves=valves,
    vertices=[[*(round(x*10000) for x in (*p,*uv[:2])),uv[2],a,b,round(w*10000)]
              for p,uv,(a,b,w) in zip(points,paint,skin)],
    indices=[i for tri in butterfly.data.loop_triangles for i in tri.vertices],
    flight=[bake(f,0,panels) for f in range(1,201)],
    split=[bake(f,panels,len(joints)) for f in range(24,74)])
(dest/'emergence.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf8')
scene.frame_set(100)
bpy.data.libraries.write(str(work / 'Vesper.blend'), {scene}, compress=True)
bpy.context.window.scene = original
result = {'scene':scene.name, 'vertices':len(points), 'triangles':len(data['indices'])//3,
          'bones':len(joints), 'valves':len(valves), 'frames':len(data['flight'])}
