"""Wolfhour winter wolf. Run pose-library.mjs first. Execute through Blender MCP
with ROOT set to the repo root. A new scene is written, leaving the open file alone.
Coordinates below are the IK solver's (+X nose, +Y up, +Z near side).
"""
import bpy
import json
import random
import struct
from math import sin, cos, pi, sqrt
from mathutils import Vector as V, Matrix
from pathlib import Path

root = Path(ROOT)
work = root / 'artifacts/wolfhour'
library = json.loads((work / 'bones.json').read_text())
names = library['names']
rng = random.Random(511)
def matrix(a):
    return Matrix([a[i:i+4] for i in range(0, 16, 4)]).transposed()
rest = [matrix(a) for a in library['rest']]
def joint(i):
    return rest[i].translation
def tip(i):
    return rest[i] @ V((1, 0, 0))

verts, faces, masks, skin, normals, locks = [], [], [], [], [], []
unit = Matrix(((.032, 0, 0, 0), (0, 0, -.032, 0), (0, .032, 0, 0), (0, 0, 0, 1)))
def vertex(p, n, tone, w, kind=0, guard=0):
    verts.append(p)
    skin.append((w, w, 0) if isinstance(w,int) else w)
    masks.append((max(0,min(tone,1)), kind, guard))
    normals.append(n.normalized())
    return len(verts)-1

def triangle(a,b,c,normal):
    if (verts[b]-verts[a]).cross(verts[c]-verts[a]).dot(normal) < 0:
        b,c=c,b
    faces.append((a,b,c))

Y = V((0,1,0))
Z = V((0,0,1))
X = V((1,0,0))

def loft(rows, count, colour, flow=None, kind=0):
    """Elliptical cross sections in a smoothly turning frame. Optional comb direction
    and lock length are evaluated on the skin, before articulation."""
    loops = []
    for i, (p,ry,rz,w) in enumerate(rows):
        axis = (rows[min(len(rows)-1,i+1)][0] - rows[max(0,i-1)][0]).normalized()
        above = Z.cross(axis).normalized()
        side = axis.cross(above)
        loop = []
        for j in range(count):
            angle = 2*pi*j/count
            u,v = cos(angle),sin(angle)
            pos = p + above * (ry*u) + side * (rz*v)
            n = (above*(u/ry)+side*(v/rz)).normalized()
            tone = colour(pos,u,v,i) if callable(colour) else colour
            loop.append(vertex(pos,n,tone,w,kind))
        loops.append(loop)
    for i,loop in enumerate(loops):
        for j,k in enumerate(loop):
            tangent = verts[loops[min(i+1,len(loops)-1)][j]]-verts[loops[max(i-1,0)][j]]
            around = verts[loop[(j+1)%count]]-verts[loop[j-1]]
            n = around.cross(tangent).normalized()
            if n.dot(normals[k]) < 0:
                n.negate()
            normals[k] = n
            if i == 0:
                continue
            a,b,c,d=loops[i-1][j-1],loops[i-1][j],k,loop[j-1]
            triangle(a,b,c,n)
            triangle(a,c,d,n)
            if flow:
                area = around.length*tangent.length*.25
                for _ in range(int(area*1.95+rng.random())):
                    r,s = rng.random(),rng.random()
                    pos = verts[a].lerp(verts[b],r).lerp(verts[d].lerp(verts[c],r),s)
                    direction, length = flow(pos)
                    if length <= .2:
                        continue
                    idx = (a if r < .5 else b) if s < .5 else (d if r < .5 else c)
                    locks.append((pos,n,direction,length,skin[idx],masks[idx][0]))
    for idx,sgn in ((0,-1),(-1,1)):
        center = rows[idx][0]
        normal = (center-rows[1 if idx == 0 else -2][0]).normalized()
        loop = loops[idx]
        cen = vertex(center,normal,masks[loop[0]][0],rows[idx][3],kind)
        for j,k in enumerate(loop):
            triangle(cen,loop[j-1],k,normal)

def oval(p, radii, bone, tone, kind=0, tilt=0, count=10):
    rows = []
    for i in range(7):
        a = (i+.04)*pi/6.08
        rows.append((p+V((cos(tilt),sin(tilt),0))*(-cos(a)*radii[0]), radii[1]*sin(a), radii[2]*sin(a), bone))
    loft(rows,count,tone,kind=kind)

def comb(p):
    return V((-1, -.28 if p.y>20 else -.9, 0)), 1.65 if p.x < 1 else 2.2
# Pelvis, tuck, long rib cage, withers and deep brisket.
loft([(V((x,y,0)),a,b,0) for x,y,a,b in [
    (-17.1,19.5,.4,.45),(-16,19,3.8,2.95),(-14,19,5.25,4),(-11.5,19.35,5.25,4.35),
    (-8,19.7,4.45,3.75),(-5,19.4,4.8,3.65),(-1,19.15,5.65,4.1),(3,19.35,6.35,4.55),
    (6,19.5,6.9,4.65),(8.5,19.65,7,4.6),(10.5,19.65,6.45,4.15),(12.5,19.7,4.95,3.2),
    (13.7,20.2,2.6,2.1),(14.25,20.5,.2,.3)]],22,
    lambda p,u,v,i:.38-.32*u+.38*max(0,-u)+.09*sin(1.6*p.x+u*5),comb)
# Nape, mantle, breast and throat.
loft([(V((x,y,0)),a,b,w) for x,y,a,b,w in [
    (6.1,19,3.8,3.7,0),(7.7,20,6.8,5.1,(0,1,.26)),(9.8,21.5,6.95,5.6,(0,1,.66)),
    (11.4,23.2,6.35,5.3,1),(13.5,25,5.5,4.9,1),(15.3,26.4,4.25,4.3,(1,2,.22)),
    (16.5,27.1,3.55,3.4,(1,2,.76)),(17.6,27.45,2.5,2.7,2)]],24,
    lambda p,u,v,i:.46-.38*u+.23*max(0,-u)+.08*cos(4*p.y+u),
    lambda p:(V((-.7 if p.y>22 else -.2,-1,0)),2.9))
# Cranial dome, forehead stop, taper to a leathery nose. The face is in skull space.
origin = tip(1)
def head(x,y,z=0):
    return origin+V((.97815*x+.20791*y,-.20791*x+.97815*y,z))
def face_colour(p,u,v,i):
    if i<6:
        return .43-.28*u+(.28 if u<-.15 else 0)-(.25 if i>=3 and 0<u<.5 else 0)
    return .66-.43*u
loft([(head(x,y),a,b,2) for x,y,a,b in [
    (-3.5,.3,.4,.5),(-2.2,.35,3.4,3.3),(-1,.35,4,3.9),(.6,.12,3.98,3.85),(2,.04,3.4,3.35),
    (3,.1,2.52,2.71),(3.8,-.25,1.9,2.1),(4.5,-.49,1.54,1.73),(6.1,-.77,1.3,1.44),
    (7.5,-.93,1.12,1.33),(8.2,-.92,.8,1.04)]],20,face_colour,
    lambda p:(V((-.85,-.7,0)),1.4 if p.x<17.5 else .22))
oval(head(8.13,-.69),(1.05,.94,1.23),2,0,1,tilt=-.15)
loft([(head(x,y),a,b,3) for x,y,a,b in [
    (.15,-2.05,1.7,2.35),(1.7,-2.24,1.44,2.05),(3.5,-2.36,.98,1.59),
    (5.6,-2.42,.65,1.3),(7,-2.35,.49,1.02),(7.55,-2.33,.16,.71)]],14,
    lambda p,u,v,i: .04 if u>.36 else .93)
oval(head(5.2,-2.04),(2.59,.23,1.63),2,0,1,-.21)
for side,ear in [(1,4),(-1,5)]:
    # Ruff and pale cheek blaze beneath a dark almond eye, amber iris and catchlight.
    loft([(head(x,y,z*side),ry,rz,2) for x,y,z,ry,rz in [
        (-3.35,-1,2.1,.65,.38),(-1.6,-.85,2.68,2.04,1.43),(.52,-1,2.72,1.79,1.25),
        (2.12,-.93,2.41,1.21,.96),(3.54,-1.16,1.56,.74,.5),(4.31,-1.02,1.23,.2,.1)]],
        11,lambda p,u,v,i:.69+.15*abs(v)-.28*max(0,u),lambda p:(V((-1,-.38,0)),1.28))
    oval(head(2.07,1.55,side*2.65),(1.22,.39,.5),2,.73,tilt=-.35)
    oval(head(2.66,.72,side*2.73),(.91,.51,.51),2,0,1,-.32)
    oval(head(2.91,.73,side*3.06),(.37,.33,.32),2,.6,2,-.24)
    oval(head(3,.72,side*3.28),(.17,.24,.14),2,0,1)
    oval(head(3.13,.85,side*3.34),(.092,.087,.09),2,1,3,count=6)
    # Pointed ear with cupped inner pinna and pale margin.
    b = joint(ear)
    tip0 = tip(ear) + V((-.35,0,side*.56))
    def ear_colour(p,u,v,i):
        return .59 if i in (1,2,3) and u<-.38 else .1
    loft([(b.lerp(tip0,f),r,r*1.04,ear) for f,r in [
        (-.22,1.78),(.04,1.98),(.32,1.53),(.71,.81),(.94,.38),(1,.13)]],12,ear_colour)
    loft([(b.lerp(tip0,f)+V((r,0,0)),.18,w,ear) for f,r,w in [
        (.14,1.73,.8),(.38,1.43,.95),(.6,.99,.6),(.87,.5,.1)]],8,.07)
    for j in range(5):
        h = head(-.3,-1+j*.73,side*(3.25+.28*sin(j)))
        loft([(h,.9,1,2),(h+V((-1.6,-.93,.36*side)),.93,.8,2),
              (h+V((-3.25,-2.4+.22*j,1.4*side)),.07,.08,2)],7,.77-.126*j)
# Separate shoulder and thigh shells keep the silhouette intact through deep flexion.
for leg in range(4):
    b = 6+leg*3
    paw = 21+leg
    front = leg<2
    v0,v1,v2,v3 = [joint(i) for i in (b,b+1,b+2,paw)]
    side = 1 if leg%2==0 else -1
    offset = V((0,0,side))
    def leg_comb(p):
        return V((-.6,-1,0)), max(0,min(1.9,(p.y-5)*.24))
    if not front:
        oval(v0+offset*.77+Y*.68,(4.32,4.7,2.37),(b,0,.2),.36,tilt=.2,count=14)
    rows = [
        (v0+Y*4.4,1.7,1.92,(b,0,.75)),(v0+Y*2.6+offset*.44,3.2,2.35,(b,0,.32)),
        (v0+offset*.58,2.98 if front else 4.55,2.49,b),
        (v0.lerp(v1,.42)+offset*.74,2.33 if front else 3.64,2.1,b),
        (v0.lerp(v1,.8)+offset*.4,1.72 if front else 2.36,1.6,(b,b+1,.16)),
        (v1+offset*.21,1.58 if front else 1.83,1.36,(b,b+1,.5)),
        (v1.lerp(v2,.24),1.25 if front else 1.61,1.14,b+1),
        (v1.lerp(v2,.66),.99,.91,b+1),(v2,1.03,.86,(b+1,b+2,.5)),
        (v2.lerp(v3,.32),.86,.81,b+2),(v2.lerp(v3,.78),.76,.85,b+2),(v3,.52,.7,paw)]
    loft(rows,12,lambda p,u,v,i: (.3 if i<4 else .61)+.14*u+.12*abs(v),leg_comb)
    oval(v3+V((.37,.19,0)),(1.42,.98,1.18),paw,.58,tilt=-.12)
    for j in range(4):
        toe=v3+V((1.57-.29*abs(j-1.5),-.11,(j-1.5)*.54))
        oval(toe,(.91,.65,.41),paw,.73,count=7)
        oval(toe+V((.76,-.22,0)),(.31,.18,.13),paw,0,1,-.31,count=5)
# Bushy guard hairs follow the three pieces of the brush.
t0,t1,t2,t3 = [joint(i) for i in (18,19,20)]+[tip(20)]
loft([(p,r,r*.86,b) for p,r,b in [
    (t0+V((1,1,0)),1.7,0),(t0,2.5,(0,18,.75)),(t0.lerp(t1,.45),2.85,18),
    (t1,3.03,(18,19,.48)),(t1.lerp(t2,.6),2.88,19),(t2,2.47,(19,20,.55)),
    (t2.lerp(t3,.68),1.92,20),(t3,1.17,20),(t3+V((.22,-1.7,0)),.13,20)]],
    14,lambda p,u,v,i:.34+.22*u if i<6 else .08,lambda p:(V((-.2,-1,0)),2.0))
base_faces,base_verts=len(faces),len(verts)
# Cards are tapered, bent locks, opaque at all scales. The lean tier omits these indices.
for p,n,d,length,w,tone in locks:
    d.normalize()
    s = n.cross(d)
    if s.length < .18:
        continue
    s.normalize()
    length *= rng.uniform(.53,1.13)
    v = (d-n*d.dot(n)+n*rng.uniform(.25,.68)+s*rng.uniform(-.24,.24)).normalized()
    r = p - n*.15
    wide = rng.uniform(.13,.38)
    shade = tone + rng.uniform(-.16,.13)
    a = vertex(r-s*wide,n,shade,w)
    b = vertex(r+s*wide,n,shade,w)
    c = vertex(p+v*length*.48-s*wide*.6,n,shade+.05,w,guard=.45)
    e = vertex(p+v*length*.48+s*wide*.6,n,shade,w,guard=.45)
    f = vertex(p+v*length-n*.17,n,shade+.1,w,guard=1)
    triangle(a,b,c,n)
    triangle(b,e,c,n)
    triangle(c,e,f,n)
assert len(verts)<65535

scene = bpy.data.scenes.new('Wolfhour • Winter coat')
scene.render.fps = library['fps']
for label, t in library['markers'].items():
    scene.timeline_markers.new(label, frame=round(t * scene.render.fps) + 1)
scene.frame_end = len(library['frames'])
old = bpy.context.window.scene
bpy.context.window.scene = scene
try:
    arm = bpy.data.armatures.new('Canis lupus')
    wolf = bpy.data.objects.new('Winter wolf • movement study', arm)
    scene.collection.objects.link(wolf)
    bpy.context.view_layer.objects.active = wolf
    wolf.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for i,name in enumerate(names):
        bone = arm.edit_bones.new(name)
        bone.head, bone.tail = unit @ joint(i), unit @ tip(i)
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh = bpy.data.meshes.new('Guard hairs and undercoat')
    mesh.from_pydata([unit @ p for p in verts],[],faces)
    mesh.update()
    obj = bpy.data.objects.new('Timber • coat', mesh)
    scene.collection.objects.link(obj)
    obj.parent = wolf
    groups = [obj.vertex_groups.new(name=n) for n in names]
    mod = obj.modifiers.new('Ridge solve','ARMATURE')
    mod.object = wolf
    for f in mesh.polygons:
        f.use_smooth = True
    mesh.normals_split_custom_set_from_vertices([(unit.to_3x3()@n).normalized() for n in normals])
    col = mesh.color_attributes.new(name='Timber',type='BYTE_COLOR',domain='POINT')
    for i,(a,b,t) in enumerate(skin):
        groups[a].add([i],1-t,'REPLACE')
        if t:
            groups[b].add([i],t,'REPLACE')
        tone, kind, guard = masks[i]
        v = .045+.55*tone
        col.data[i].color = [(v,v*.95,v*.92,1),(.008,.006,.009,1),(1,.42,.03,1),(1,1,1,1)][kind]
    mat = bpy.data.materials.new('Timber • saddle to cream')
    if not mat.use_nodes:
        mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name='Timber'
    mat.node_tree.links.new(node.outputs[0],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    for t,frame in enumerate(library['frames']):
        for i,name in enumerate(names):
            bone = wolf.pose.bones[name]
            local = bone.bone.matrix_local
            last = bone.rotation_quaternion.copy()
            bone.matrix_basis = local.inverted() @ unit @ matrix(frame[i]) @ unit.inverted() @ local
            if bone.rotation_quaternion.dot(last)<0:
                bone.rotation_quaternion.negate()
            for path in ('location','rotation_quaternion','scale'):
                bone.keyframe_insert(data_path=path,frame=t+1,group=name)
    wolf.animation_data.action.name = 'Trot • Lope • Call • Rest • Scent • Play • Pounce'
    scene.frame_set(round(6.8 * scene.render.fps) + 1)
    bpy.context.view_layer.update()
    bpy.data.libraries.write(str(work / 'Winter Wolf.blend'), {scene}, compress=True)
    # One shared, indexed bind pose. 16 bytes/point. Read by wolfhour-pelt.js.
    out = root / 'src/themes/wolfhour/assets/winter-wolf.bin'
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('wb') as f:
        f.write(struct.pack('<4sIIII',b'WLF1',len(verts),len(faces),base_verts,base_faces))
        for p,n,(tone,kind,hair),(a,b,t) in zip(verts,normals,masks,skin):
            f.write(struct.pack('<3h3b7B',*[round(x*512) for x in p],*[round(x*127) for x in n],
                                round(tone*255),kind,round(hair*255),a,b,round(t*255),0))
        for tri in faces:
            f.write(struct.pack('<3H',*tri))
    result = dict(verts=len(verts),faces=len(faces),body=base_faces,bones=len(arm.bones),
                  scene=scene.name,bytes=out.stat().st_size)
finally:
    bpy.context.window.scene = old
