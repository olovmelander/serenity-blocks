# Helper A2: build the BW_A_ranges scene from a heightfield (data API only; touches nothing else).
# Run inside Blender via: ns = {'BAKE': <dir>, 'TILT': deg, 'KEY': (x, y, z)}; exec(open(this).read(), ns)
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

BAKE = BAKE  # noqa: F821  (given by the caller)
meta = json.load(open(os.path.join(BAKE, 'meta.json')))
LX, LZ, NX, NZ, CELL = meta['LX'], meta['LZ'], meta['NX'], meta['NZ'], meta['CELL']
H = np.fromfile(os.path.join(BAKE, 'height.f32'), dtype='<f4').reshape(NZ, NX)
A = np.fromfile(os.path.join(BAKE, 'albedo.f32'), dtype='<f4').reshape(NZ, NX)
EXT = 96  # columns added each side, so shadows and sky occlusion wrap across the period

NAME = 'BW_A_ranges'
scene = bpy.data.scenes.get(NAME) or bpy.data.scenes.new(NAME)
coll = bpy.data.collections.get(NAME)
if coll is None:
    coll = bpy.data.collections.new(NAME)
if coll.name not in [c.name for c in scene.collection.children]:
    scene.collection.children.link(coll)

# Remove my previous objects (only mine, by name).
for name in ('BW_A_range_mesh', 'BW_A_key', 'BW_A_cam'):
    ob = bpy.data.objects.get(name)
    if ob is not None:
        data = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if data is not None and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)

# ── the mesh ──
cols = np.arange(-EXT, NX + EXT)
W = cols.size
xs = cols * CELL
ys = np.arange(NZ) * CELL
hh = H[:, cols % NX]
aa = A[:, cols % NX]
X, Y = np.meshgrid(xs, ys)
co = np.stack([X, Y, hh], axis=-1).reshape(-1, 3).astype(np.float32)
nv = co.shape[0]
ii, jj = np.meshgrid(np.arange(W - 1), np.arange(NZ - 1))
v0 = (jj * W + ii).ravel()
quads = np.stack([v0, v0 + 1, v0 + 1 + W, v0 + W], axis=-1).astype(np.int32)
nf = quads.shape[0]
me = bpy.data.meshes.new('BW_A_range_mesh')
me.vertices.add(nv)
me.vertices.foreach_set('co', co.ravel())
me.loops.add(nf * 4)
me.loops.foreach_set('vertex_index', quads.ravel())
me.polygons.add(nf)
me.polygons.foreach_set('loop_start', (np.arange(nf) * 4).astype(np.int32))
me.polygons.foreach_set('use_smooth', np.ones(nf, dtype=bool))
me.update(calc_edges=True)
attr = me.color_attributes.new('albedo', 'FLOAT_COLOR', 'POINT')
rgba = np.repeat(aa.reshape(-1, 1), 4, axis=1).astype(np.float32)
rgba[:, 3] = 1
attr.data.foreach_set('color', rgba.ravel())
ob = bpy.data.objects.new('BW_A_range_mesh', me)
coll.objects.link(ob)

# ── materials: diffuse from the albedo attribute; and one that emits its depth ──
def node_mat(name):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return mat, nt

mat, nt = node_mat('BW_A_snow')
at = nt.nodes.new('ShaderNodeAttribute')
at.attribute_name = 'albedo'
bs = nt.nodes.new('ShaderNodeBsdfDiffuse')
out = nt.nodes.new('ShaderNodeOutputMaterial')
nt.links.new(at.outputs['Color'], bs.inputs['Color'])
nt.links.new(bs.outputs['BSDF'], out.inputs['Surface'])

dmat, dt = node_mat('BW_A_depth')
geo = dt.nodes.new('ShaderNodeNewGeometry')
sep = dt.nodes.new('ShaderNodeSeparateXYZ')
mr = dt.nodes.new('ShaderNodeMapRange')
mr.inputs['From Min'].default_value = 0.0
mr.inputs['From Max'].default_value = LZ
em = dt.nodes.new('ShaderNodeEmission')
em.inputs['Strength'].default_value = 1.0
dout = dt.nodes.new('ShaderNodeOutputMaterial')
dt.links.new(geo.outputs['Position'], sep.inputs['Vector'])
dt.links.new(sep.outputs['Y'], mr.inputs['Value'])
dt.links.new(mr.outputs['Result'], em.inputs['Color'])
dt.links.new(em.outputs['Emission'], dout.inputs['Surface'])
me.materials.clear()
me.materials.append(mat)

# ── the key: the brightest curtains, a broad soft light ──
KEY = Vector(KEY).normalized()  # noqa: F821  (toward the light, Blender axes: x right, y away, z up)
ld = bpy.data.lights.new('BW_A_key', 'SUN')
ld.energy = 1.0
ld.angle = math.radians(SOFT)  # noqa: F821
key = bpy.data.objects.new('BW_A_key', ld)
key.rotation_euler = KEY.to_track_quat('Z', 'Y').to_euler()
coll.objects.link(key)

# ── the sky: brighter up and beyond the range (where the aurora is), dim under the horizon ──
world = bpy.data.worlds.get('BW_A_sky') or bpy.data.worlds.new('BW_A_sky')
world.use_nodes = True
wt = world.node_tree
for n in list(wt.nodes):
    wt.nodes.remove(n)
tc = wt.nodes.new('ShaderNodeTexCoord')
ws = wt.nodes.new('ShaderNodeSeparateXYZ')
up = wt.nodes.new('ShaderNodeMapRange')
up.inputs['From Min'].default_value = -0.05
up.inputs['From Max'].default_value = 0.25
up.inputs['To Min'].default_value = 0.12
up.inputs['To Max'].default_value = 1.0
far = wt.nodes.new('ShaderNodeMapRange')
far.inputs['From Min'].default_value = -1.0
far.inputs['From Max'].default_value = 1.0
far.inputs['To Min'].default_value = 1.0 - SKYBIAS  # noqa: F821
far.inputs['To Max'].default_value = 1.0
mul = wt.nodes.new('ShaderNodeMath')
mul.operation = 'MULTIPLY'
bg = wt.nodes.new('ShaderNodeBackground')
wout = wt.nodes.new('ShaderNodeOutputWorld')
wt.links.new(tc.outputs['Generated'], ws.inputs['Vector'])
wt.links.new(ws.outputs['Z'], up.inputs['Value'])
wt.links.new(ws.outputs['Y'], far.inputs['Value'])
wt.links.new(up.outputs['Result'], mul.inputs[0])
wt.links.new(far.outputs['Result'], mul.inputs[1])
wt.links.new(mul.outputs['Value'], bg.inputs['Color'])
wt.links.new(bg.outputs['Background'], wout.inputs['Surface'])
scene.world = world

# ── the camera: orthographic, from the front, tipped down by TILT ──
tilt = math.radians(TILT)  # noqa: F821
hmax = float(H.max())
RW = RES  # noqa: F821
RH = RESY  # noqa: F821
top = LX * RH / RW
need = hmax * math.cos(tilt) + LZ * math.sin(tilt)
assert need < top - 0.004, f'range {need:.3f} does not fit the strip {top:.3f}'
fwd = Vector((0, math.cos(tilt), -math.sin(tilt)))
upv = Vector((0, math.sin(tilt), math.cos(tilt)))
cd = bpy.data.cameras.new('BW_A_cam')
cd.type = 'ORTHO'
cd.ortho_scale = LX
cd.clip_start = 0.01
cd.clip_end = 50
cam = bpy.data.objects.new('BW_A_cam', cd)
centre = Vector((LX / 2, 0, 0)) + upv * (top / 2) - fwd * 10
cam.location = centre
cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
coll.objects.link(cam)
scene.camera = cam

r = scene.render
r.engine = 'CYCLES'
r.resolution_x = RW
r.resolution_y = RH
r.resolution_percentage = 100
r.film_transparent = True
r.image_settings.file_format = 'OPEN_EXR'
r.image_settings.color_depth = '32'
r.image_settings.color_mode = 'RGBA'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 3
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'

json.dump({'RW': RW, 'RH': RH, 'top': top, 'LX': LX, 'tilt': TILT, 'need': need}, open(os.path.join(BAKE, 'render.json'), 'w'))  # noqa: F821
result = {
    'scene': scene.name, 'verts': nv, 'faces': nf, 'RW': RW, 'RH': RH, 'top': top, 'need': need, 'hmax': hmax,
    'objects': [o.name for o in coll.objects],
}
