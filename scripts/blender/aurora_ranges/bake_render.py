# Helper A2: render the three passes of BW_A_ranges and dump them as raw float32 (bottom row first).
# ns = {'BAKE': dir, 'PASSES': ['key', 'sky', 'depth'], 'SAMPLES': {...}}
import os
import time

import bpy
import numpy as np

NAME = 'BW_A_ranges'
scene = bpy.data.scenes[NAME]
BAKE = BAKE  # noqa: F821
key = bpy.data.objects['BW_A_key']
world = scene.world
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
dmat = bpy.data.materials['BW_A_depth']
vl = scene.view_layers[0]
done = {}
for name in PASSES:  # noqa: F821
    t0 = time.time()
    key.hide_render = name != 'key'
    bg.inputs['Strength'].default_value = 1.0 if name == 'sky' else 0.0
    vl.material_override = dmat if name == 'depth' else None
    scene.cycles.samples = SAMPLES.get(name, 64)  # noqa: F821
    scene.cycles.max_bounces = 0 if name == 'depth' else 3
    path = os.path.join(BAKE, f'r_{name}.exr')
    scene.render.filepath = path
    scene.render.use_file_extension = False
    bpy.ops.render.render(write_still=True, scene=NAME)
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    px.astype('<f4').tofile(os.path.join(BAKE, f'r_{name}.f32'))
    arr = px.reshape(h, w, 4)
    done[name] = {
        'w': w, 'h': h, 'seconds': round(time.time() - t0, 1),
        'max': float(arr[..., :3].max()), 'mean': float(arr[..., 0][arr[..., 3] > 0.5].mean()),
    }
vl.material_override = None
key.hide_render = False
result = done
