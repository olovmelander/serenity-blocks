"""Rainbark's three birds. Run in an empty Blender scene with Blender MCP.

Builds editable, skinned meshes and one marked flight/behaviour action on each rig.
The compact game pack stores rest geometry, skin and local rotations relative to
the bind pose. No importer, extra requests or animation mixer on theme startup.
"""
import base64
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / 'src/themes/rainbark/rainbark-aviary.json'
SOURCE = ROOT / '.playground-shots/rainbark/aviary.blend'
# In modelling space X is the bill, Y up, Z starboard. Blender is Z up.
TO_BLENDER = Matrix.Rotation(math.pi / 2, 3, 'X')
BONES = [
    ('Breast', -1, (0, 0, 0)),
    ('Nape', 0, (.134, .048, 0)),
    ('Tail', 0, (-.153, .004, 0)),
    ('Feet', 0, (-.016, -.059, 0)),
]
for side, sign in [('L', -1), ('R', 1)]:
    BONES.extend([
        ('Arm.' + side, 0, (.067, .05, sign * .057)),
        ('Wrist.' + side, len(BONES), (.080, .055, sign * .292)),
        ('Fan.' + side, 2, (-.166, .004, sign * .019)),
    ])

# pitch of breast, neck, head turn, tail, feet, then sweep/lift/twist
# at shoulder and wrist, finally the spread of the outer rectrices (degrees).
POSES = {
    'lift':    (5, -4, 0, -6, -68,   5, 65,  4, -10,  -8, -11,  4),
    'drive':   (2, -2, 0, -2, -68,   8,  6, 12,  -6,  24,  -7,  0),
    'down':    (-2, 3, 0,  7, -68, -10,-46,  7,  -5,  -2,  -4,  1),
    'recover': (1, -2, 0,  2, -68, -16, 11,-12, -32, -40,  13,  2),
    'glide':   (2, -3, 0,  0, -68,  -6, 12,  2,  -9, -10,  -6,  4),
    'brake':   (36,-32, 0, 19, -10,  13, 74, 15,  -8, -25, -12, 22),
    'sit':     (39,-34, 0,  6, -26, -84,  1, 83,  -2,   9,  -4,  0),
    'look':    (43,-31,39,  3, -30, -84,  1, 83,  -2,   9,  -4,  1),
    'preen':   (27,-54,124, 9, -14, -80,  4, 75,  -6,   6,  -4,  5),
    'spring':  (20,-15, 0, 14, -7,   -9, 41, 12, -26, -14,   3, 14),
}
SPECIES = [
    # Head, crown, mantle, shoulder, coverts, secondaries, primaries, breast,
    # throat, vent, eye patch, upper bill, lower bill, rump, tail length
    ('Rainbow lorikeet', '223ca9 437fff 19835a 62b423 b8db25 078884 113588 ff6119 ffc322 2141b3 233696 ff4421 931911 04c294', .49),
    ('Scarlet macaw', 'ed182c ff4226 c6092a ff3814 ffca16 07a2db 173193 f42519 ff4320 a90838 fff3d9 ffe4ad 201427 17bce0', .71),
    ('Azure kingfisher', '14458e 10bbdb 0754a7 06adc4 1d73c9 1841a1 101956 ff8721 fff5dd d15522 e05017 182340 3e2035 22e2fd', .32),
]


def linear(rgb):
    return [((x / 255 + .055) / 1.055) ** 2.4 if x > 10 else x / 3294.6 for x in rgb]


def tint(c, gain):
    return tuple(min(255, int(v * gain)) for v in c)


def rgb(s):
    return tuple(bytes.fromhex(s))


class Skin:
    def __init__(self):
        self.vertices, self.faces, self.paint, self.skin = [], [], [], []

    def v(self, pos, color, bone, bone2=None, weight=0):
        self.vertices.append(TO_BLENDER @ Vector(pos))
        self.paint.append(color)
        self.skin.append((bone, bone if bone2 is None else bone2, weight))
        return len(self.vertices) - 1

    def join(self, start, rows, cols, closed=True, flip=False):
        for i in range(rows - 1):
            for j in range(cols if closed else cols - 1):
                a = start + i * cols + j
                b = start + i * cols + ((j + 1) % cols)
                face = (a, b, b + cols, a + cols)
                self.faces.append(face[::-1] if flip else face)

    def loft(self, rings, bone, color, sides=12):
        start = len(self.vertices)
        for i, (x, y, z, h, w) in enumerate(rings):
            for j in range(sides):
                a = j * math.tau / sides
                c = color(i, math.cos(a), j) if callable(color) else color
                self.v((x, y + h * math.cos(a), z + w * math.sin(a)), c, bone)
        self.join(start, len(rings), sides)

    def oval(self, center, size, bone, color, n=8, m=5):
        x, y, z = center
        a, b, c = size
        rings = []
        for i in range(m + 1):
            t = math.pi * i / m
            r = max(.01, math.sin(t))
            rings.append((x - a * math.cos(t), y, z, b * r, c * r))
        self.loft(rings, bone, color, n)

    def plume(self, root, tip, width, bone, base, end, side=1, arm=False, arch=.009):
        # Cambered, overlapping asymmetric vanes. Each shaft catches a narrow rim.
        start = len(self.vertices)
        a, b = Vector(root), Vector(tip)
        w = Vector((b.z-a.z, 0, a.x-b.x)).normalized() * width
        for t, r in [(0, .38), (.36, 1), (.86, .86), (1, .1)]:
            center = a.lerp(b, t)
            center.y += arch * math.sin(math.pi*t)
            for across in (-1, 0, .78):
                p = center + w * (across * r)
                p.y += .004 * r * (1 - abs(across))
                tone = tuple(int(x*(1-t) + y*t) for x, y in zip(base, end))
                k = max(0, min(1, (abs(p.z) - .255) / .069)) if arm else 0
                self.v(p, tint(tone, .81 if across < 0 else (1.13 if not across else .86)), bone, bone+1, k)
        self.join(start, 4, 3, False, True)


def sculpt(species):
    name, paint, tail = SPECIES[species]
    head, crown, back, arm, bar, second, tips, bib, throat, vent, patch, bill, lower, rump = map(rgb, paint.split())
    macaw, king = species == 1, species == 2
    skin = Skin()
    black, ivory, amber = map(rgb, ['080f20', 'ffffe9', 'ffb32f'])

    def breast(i, y, j):
        if y > .48:
            return rump if i < 3 else back
        if y > -.26:
            return back if i < 5 else arm
        if i < 3:
            return vent
        return throat if i > 5 else (bib if y < -.64 else (bib if species else throat))

    skin.loft([(-.24, .013, 0, .002, .003), (-.18, .008, 0, .043, .048),
               (-.105, -.003, 0, .071, .068), (-.04, -.009, 0, .093, .082),
               (.039, -.005, 0, .103, .091), (.104, .012, 0, .096, .08),
               (.157, .031, 0, .069, .062), (.196, .05, 0, .014, .02)], 0, breast, 18)
    # A full nape overlaps the throat through a backwards turn.
    skin.oval((.15, .076, 0), (.101, .09, .084), 1,
              lambda i, y, j: crown if y > .58 else throat if y < -.63 else head, 18, 10)
    if king:
        skin.loft([(.212, .081, 0, .023, .039), (.28, .077, 0, .016, .025),
                   (.421, .071, 0, .001, .001)], 1, lambda i, y, j: bill if y > 0 else lower, 8)
    else:
        length = .028 if macaw else 0
        skin.loft([(.212, .079, 0, .032, .046), (.238, .086, 0, .044, .049),
                   (.268+length, .077, 0, .036, .038), (.279+length, .058, 0, .025, .029),
                   (.276+length, .038, 0, .016, .019), (.263+length, .018, 0, .001, .003)],
                  1, lambda i, y, j: tint(bill, 1.08 - .09*i) if i < 4 else lower, 10)
        skin.oval((.234+length*.4, .041, 0), (.035, .022, .036), 1, lower)
    for side in (-1, 1):
        wing = 4 if side < 0 else 7
        def at(x, y, z):
            return (x, y, z * side)
        if not king:
            skin.oval(at(.247, .105, .042), (.007, .004, .003), 1, lower, 6, 3)
        skin.oval(at(.182, .073, .064), (.056, .047 if macaw else .031, .019), 1, patch, 12, 7)
        if king:
            skin.oval(at(.145, .058, .078), (.043, .018, .008), 1, ivory)
            skin.oval(at(.175, .093, .079), (.06, .016, .01), 1, black)
        for i in range(6):
            skin.oval(at(.111+.009*i, .066+.010*i, .079-.001*i), (.024, .0038, .0045), 1,
                      tint(crown, 1.2) if not macaw else (head if i < 2 else patch), 6, 3)
        for z, r, color in [(.082, .022, black), (.085, .017, ivory if macaw else amber),
                            (.089, .013, black)]:
            skin.oval(at(.198, .094, z), (r, r, .006), 1, color, 12, 5)
        skin.oval(at(.202, .1, .095), (.0044, .0044, .002), 1, ivory, 6, 4)
        # Wing membrane from the scapula to the metacarpus, with a bright lining.
        start = len(skin.vertices)
        for z, front, rear, h in [(.044,.109,-.123,.067),(.149,.125,-.152,.069),
                                  (.257,.127,-.137,.057),(.317,.102,-.106,.054),
                                  (.425,.074,-.068,.046),(.516,.023,-.031,.033)]:
            for t in (0, .34, .73, 1):
                k = max(0, min(1, (z-.255)/.069))
                skin.v(at(front+(rear-front)*t, h-.026*t*t, z),
                       (arm if t < .5 else bar) if z < .34 else second, wing, wing+1, k)
        skin.join(start, 6, 4, False, side < 0)
        # Long fingered primaries, rounded secondaries, two overlapping rows of coverts.
        for i in range(10):
            t = i/9
            skin.plume(at(.082-.044*t, .052, .303-.031*t),
                       at(.014-.216*t, .019-.016*t, .61-.32*t**1.65), .033, wing,
                       second, tint(tips, 1.32-.46*t), side, True)
        for i in range(9):
            t = i/8
            skin.plume(at(.068, .06, .269-.202*t),
                       at(-.194-.039*math.sin(math.pi*t), .019, .29-.24*t), .029, wing,
                       bar, second, side, True)
        for row in range(2):
            for i in range(12):
                t = i/11
                z = .059+.29*t
                skin.plume(at(.098-.038*t*t, .076+row*.008, z),
                           at(-.131+.094*t*t+.076*row, .059+.012*row, z+.092*t),
                           .026, wing, arm, bar if not row else tint(arm, 1.24), side, True)
        for i in range(4):
            t = i/4
            skin.plume(at(-.123, .013, .013+.009*i),
                       at(-tail+(.13 if not king else .052)*t, -.012, .023+.076*t),
                       .027, 2 if not i else wing+2, rump if king else back,
                       tips if i else second, side, arch=.014)
        # Tarsi and opposed curved toes folded into the belly in flight.
        skin.oval(at(-.016, -.098, .036), (.014, .043, .012), 3, rgb('886361'))
        for i in (-1, 1):
            skin.oval(at(-.016+i*.017, -.134, .036), (.025, .008, .009), 3, rgb('5a4140'))
            skin.oval(at(-.016+i*.036, -.144, .036), (.005, .012, .006), 3, black, 6, 4)
    return skin


def rotations(values):
    pitch, neck, turn, tail, feet, sweep, lift, twist, fold, flex, roll, fan = values

    def rot(axis, angle):
        return Matrix.Rotation(math.radians(angle), 3, axis)

    out = [rot('Z', pitch), rot('Y', -turn) @ rot('Z', neck),
           rot('Z', tail), rot('Z', feet)]
    for s in (-1, 1):
        out.extend([rot('Y', sweep*s) @ rot('X', -lift*s) @ rot('Z', twist),
                    rot('Y', fold*s) @ rot('X', -flex*s) @ rot('Z', roll), rot('Y', fan*s)])
    return out


def rig_bird(id, scene, material):
    name = SPECIES[id][0]
    skin = sculpt(id)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(skin.vertices, [], skin.faces)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', [True]*len(mesh.polygons))
    mesh.materials.append(material)
    plumage = mesh.color_attributes.new(name='Plumage', type='BYTE_COLOR', domain='POINT')
    for el, c in zip(plumage.data, skin.paint):
        el.color = (*linear(c), 1.0)
    bird = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(bird)
    armature = bpy.data.armatures.new(name + ' skeleton')
    rig = bpy.data.objects.new(name + ' rig', armature)
    scene.collection.objects.link(rig)
    rig.show_in_front = True
    armature.display_type = 'STICK'
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    joints = []
    for label, parent, pivot in BONES:
        b = armature.edit_bones.new(label)
        b.head = TO_BLENDER @ Vector(pivot)
        b.tail = b.head + Vector((0, .058, 0))
        if parent >= 0:
            b.parent = joints[parent]
        joints.append(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    bird.parent = rig
    rig.location.z = (1-id)*.86
    mod = bird.modifiers.new(name='Flight', type='ARMATURE')
    mod.object = rig
    groups = [bird.vertex_groups.new(name=n) for n, _, _ in BONES]
    for i, (a, b, k) in enumerate(skin.skin):
        if k < 1:
            groups[a].add([i], 1-k, 'REPLACE')
        if k > 0:
            groups[b].add([i], k, 'REPLACE')

    bird.shape_key_add(name='Basis')
    tucked = bird.shape_key_add(name='Tuck feathers')
    for point, (bone, _, _) in zip(tucked.data, skin.skin):
        if bone in (4, 7):
            point.co.x = .064 + (point.co.x - .064) * .5
            point.co.y = math.copysign(.057 + (abs(point.co.y) - .057) * (.49 if id == 2 else .6), point.co.y)
    for frame, key in [(1,'lift'), (5,'drive'), (9,'down'), (13,'recover'), (17,'lift'),
                       (25,'glide'), (36,'brake'), (46,'sit'), (57,'look'), (72,'preen'),
                       (86,'sit'), (93,'spring'), (99,'lift')]:
        for (label, _, _), rot in zip(BONES, rotations(POSES[key])):
            pb = rig.pose.bones[label]
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (TO_BLENDER @ rot @ TO_BLENDER.transposed()).to_quaternion()
            pb.keyframe_insert(data_path='rotation_quaternion', frame=frame)
        tucked.value = float(key in ('sit', 'look', 'preen'))
        tucked.keyframe_insert(data_path='value', frame=frame)
        if id == 0:
            scene.timeline_markers.new(key, frame=frame)
    rig.animation_data.action.name = name + ' | flight, landing and departure'
    return pack(mesh, skin, name)


def bough():
    """A forked, flowering lateral. A level stretch at the origin seats the toes."""
    import random
    rnd = random.Random(261)
    skin = Skin()

    def shoot(path, wood):
        start = len(skin.vertices)
        for i, (x, y, z, radius) in enumerate(path):
            a = Vector(path[max(i-1, 0)][:3])
            b = Vector(path[min(i+1, len(path)-1)][:3])
            tangent = (b-a).normalized()
            up = Vector((0, 0, 1)).cross(tangent).normalized()
            normal = tangent.cross(up)
            for k in range(10):
                phase = math.tau*k/10
                ray = up*math.cos(phase) + normal*math.sin(phase)
                tone = tint(rgb(wood), rnd.uniform(.62, 1.16)*(.96 + ray.y*.38))
                skin.v(Vector((x, y, z)) + ray * radius * rnd.uniform(.93, 1.07), tone, 0)
        skin.join(start, len(path), 10)

    def foliage(x, y, z, s, count, flowers=False):
        for i in range(count):
            angle = i*2.4
            d = s*rnd.uniform(.16,.42)
            # Pendent, sickle-shaped leaves, tips turned towards the light.
            a = Vector((x, y, z))
            direction = Vector((math.cos(angle), rnd.uniform(-1.6,.18), math.sin(angle)))
            wide = Vector((-math.sin(angle), .35, math.cos(angle)))
            pigment = rgb(rnd.choice(['528434','92b929','217953','338566','74a141','d47129']))
            start = len(skin.vertices)
            for f, r in [(0, .04), (.23, .86), (.57, 1), (.84,.45), (1,.02)]:
                mid = a + d*(f*direction + Vector((.12, .23, .13))*math.sin(math.pi*f))
                for j in (-1, 0, 1):
                    pos = mid + wide*(r*j*d*.126) + Vector((0, .017*d*r*(1-abs(j)), 0))
                    skin.v(pos, tint(pigment, (.86,1.3,1)[j+1]*(.59 + .64*f)), 0)
            skin.join(start, 5, 3, False)
        if flowers:
            for j in range(3):
                center = Vector((x+.056*j*s, y+.044*s, z+.038*s*(j%2)))
                skin.oval(center, (.031*s, .044*s, .031*s), 0, rgb('dc4434'), 6, 3)
                for k in range(21):
                    az = 2.4*k
                    reach = rnd.uniform(.023,.078)*s
                    tip = center + Vector((reach*math.cos(az), rnd.uniform(.05,.106)*s, reach*math.sin(az)))
                    base = skin.v(center, rgb('d82542'), 0)
                    skin.v(tip, rgb('ffb840'), 0)
                    skin.v(center+Vector((.013*s, 0, .012*s)), rgb('fc3759'), 0)
                    skin.faces.append((base, base+1, base+2))
                    skin.oval(tip, (.007*s,)*3, 0, rgb('ffe475'), 4, 2)

    shoot([(-4.4,-1.34,.4,.34), (-2.28,-.48,.21,.233), (-1.68,-.46,.1,.195),
           (-1.23,-.265,.08,.157), (-.92,-.285,.092,.127), (-.53,-.115,.02,.094),
           (-.31,-.049,0,.053), (0,-.045,0,.045), (.32,-.04,0,.041),
           (.53,.026,-.036,.025), (.74,.056,-.117,.013), (.91,.18,-.086,.002)], '9d633f')
    shoot([(-1.36,-.33,0,.096), (-1.12,-.116,-.116,.065), (-1.08,.12,-.08,.043),
           (-.94,.214,-.036,.028), (-.84,.49,-.104,.018), (-.68,.64,-.162,.002)], '9b6542')
    shoot([(-.54,-.122,.016,.045), (-.39,-.242,.081,.027), (-.15,-.31,.1,.019),
           (.05,-.46,.11,.004)], '7b4b37')
    for x, y, z, s, flowers in [(-1.83,-.35,.17,1.5,0),(-1.13,-.09,.05,1.14,0),
            (-1,.18,0,.98,0),(-.78,.5,-.116,.84,0),(-.69,.61,-.14,.6,1),
            (-.45,-.21,.07,.87,0),(-.15,-.31,.11,.73,0),(.04,-.43,.11,.7,0),
            (.55,.029,-.05,.72,0),(.74,.054,-.11,.63,1),(.89,.16,-.09,.59,0)]:
        foliage(x,y,z,s,9,flowers)
    return skin


def pack(mesh, skin, name, scale=1):
    mesh.calc_loop_triangles()
    packed = bytearray()
    for v, color, (a, b, k) in zip(mesh.vertices, skin.paint, skin.skin):
        packed.extend(struct.pack('<hhhbbbBBBBBB',
                                  *(round(x*32767/scale) for x in TO_BLENDER.transposed() @ v.co),
                                  *(round(x*127) for x in TO_BLENDER.transposed() @ v.normal),
                                  *color, a, b, round(k*255)))
    for tri in mesh.loop_triangles:
        packed.extend(struct.pack('<HHH', *tri.vertices))
    return dict(name=name, scale=scale, count=len(mesh.vertices), data=base64.b64encode(packed).decode())


def main():
    scene = bpy.context.scene
    if len(scene.objects):
        raise RuntimeError('Run in an empty scene')
    scene.name = 'Rainbark | field studies'
    scene.frame_start, scene.frame_end = 1, 99
    scene.render.fps = 60
    material = bpy.data.materials.new('Iridescent feather')
    if not material.use_nodes:
        material.use_nodes = True
    nt = material.node_tree
    color = nt.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Plumage'
    shader = nt.nodes.get('Principled BSDF')
    nt.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = .73
    shader.inputs['Specular IOR Level'].default_value = .17
    birds = [rig_bird(i, scene, material) for i in range(len(SPECIES))]
    scene.frame_set(46)
    # Read the animated bones at the pose markers in modelling coordinates.
    rig = bpy.context.view_layer.objects.active
    clips = {}
    for marker in scene.timeline_markers:
        if marker.name in clips:
            continue
        scene.frame_set(marker.frame)
        clip = []
        for label, _, _ in BONES:
            q = rig.pose.bones[label].rotation_quaternion
            local = (TO_BLENDER.transposed() @ q.to_matrix() @ TO_BLENDER).to_quaternion()
            clip.append([round(x, 6) for x in (local.x, local.y, local.z, local.w)])
        clips[marker.name] = clip
    scene.frame_set(25)
    perch = bough()
    mesh = bpy.data.meshes.new('Flowering gum')
    mesh.from_pydata(perch.vertices, [], perch.faces)
    mesh.update()
    mesh.materials.append(material)
    plumage = mesh.color_attributes.new(name='Plumage', type='BYTE_COLOR', domain='POINT')
    for el, c in zip(plumage.data, perch.paint):
        el.color = (*linear(c), 1.0)
    branch = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(branch)
    branch.location.z = -1.7
    packed = pack(mesh, perch, mesh.name, 5)
    OUTPUT.write_text(json.dumps(dict(bones=BONES, poses=clips, birds=birds, perch=packed), separators=(',', ':'))+'\n')
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE), compress=True, copy=True)
    return dict(birds=[(b['name'], b['count']) for b in birds], poses=list(clips),
                source=str(SOURCE), bytes=OUTPUT.stat().st_size)


if __name__ == '__main__':
    result = main()
