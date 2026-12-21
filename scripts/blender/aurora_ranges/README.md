# Aurora Dreams' snow ranges: how `aurora-ranges-data.js` is made

`src/ui/effects/breathing/worlds/aurora-ranges-data.js` is generated: do not edit it by hand.
`aurora-ranges.js` (beside it) decodes it into one 1152 x 128 RGBA8 DataTexture, and `aurora.js`
samples it once per range per pixel (`RANGES`, `aur_rangeFace`). The strip holds, per texel:

- R: sqrt(key light / KEYMAX), the snow lit by one soft key from up and to the left (the curtains);
- G: sqrt(sky light / SKYMAX), the snow lit by the night sky alone (ambient occlusion in it);
- B: depth of the visible point, 0 at the front of the range to 1 at its back (the shader's haze);
- A: the crest height of the column (0..1 of the strip), the same down the whole column.

Above the crest, R, G and B repeat the column's topmost face value, so bilinear filtering on the
silhouette never reads empty sky. The strip tiles across (x is periodic).

## The pipeline (four steps)

Node 20+ and Blender 4.x/5.x with numpy (Blender's own Python has it). Run the Node steps from this
folder inside the repo (`module.mjs` imports fflate from three). The scripts write only into the bake
folder they are given (`<bake>` below): keep it out of the tracked tree, for example under
`artifacts/`, which git ignores.

1. **Heightfield** (Node): `gen.mjs` grows a periodic alpine landform: pyramidal peaks along a
   wandering divide, every face fluted into ribs and gullies, a jagged saddle ridge, foothill spurs,
   light droplet erosion (heavy erosion eats the summits), then an albedo from slope, curvature and
   strata (snow where the slope lets it lie, rock on ribs and bands, forest in low valleys).
   Writes `height.f32`, `albedo.f32`, `meta.json`, `front.png`, `plan.png`.

   The higher resolution bake uses the same landform as trial eight (seed 7, tilt 4).

   ```bash
   NX=1152 HSCALE=0.8 SNOW0=1.0 SNOW1=1.55 DROPS=900000 ERODE=0.3 CAP=4 MAJOR=12 MINOR=22 \
   PH0=0.22 PH1=0.16 PS0=0.26 PS1=0.14 MZ=0.6 JAG=0.6 node gen.mjs ../../../artifacts/aurora-ranges/v8 7 4
   ```

   With these settings `height.f32` and `albedo.f32` come out byte for byte as in the shipped bake
   (checked 2026-12-03; it takes about 30 s).

2. **Scene** (Blender, data API only): `bake_setup.py` builds the scene `BW_A_ranges` (collection
   of the same name; mesh `BW_A_range_mesh` with 96 wrap columns each side so shadows and sky
   occlusion tile, sun `BW_A_key`, orthographic camera `BW_A_cam` from the front tipped down by
   TILT, world `BW_A_sky`, materials `BW_A_snow` and `BW_A_depth`). It removes only its own objects
   by name and touches nothing else. Run it in Blender's Python (for example through the Blender
   MCP `execute_blender_code`) with its inputs in the namespace:

   ```python
   ns = {'BAKE': r'<abs path of bake>', 'TILT': 4, 'KEY': (-0.88, 0.06, 0.50), 'SOFT': 10,
         'SKYBIAS': 0.5, 'RES': 2304, 'RESY': 256}
   exec(open(r'<abs path of this folder>/bake_setup.py').read(), ns)
   ```

   (`KEY` points toward the light in Blender axes: x right, y away, z up. `SOFT` is the sun's
   angle in degrees. The render is RES x RESY = 2304 x 256; `render.json` records it, and the
   script stops if the range does not fit the strip's height.)

3. **Render** (Blender, Cycles): `bake_render.py` renders three passes with `scene='BW_A_ranges'`
   (key only, sky only, depth as emission) and dumps each as `r_<pass>.exr` and raw float32
   `r_<pass>.f32` (bottom row first):

   ```python
   ns = {'BAKE': r'<abs path of bake>', 'PASSES': ['key', 'sky', 'depth'], 'SAMPLES': {'key': 32, 'sky': 48, 'depth': 8}}
   exec(open(r'<abs path of this folder>/bake_render.py').read(), ns)
   ```

   `SAMPLES` maps each pass to its sample count. The current bake uses Blender 5.3 with CPU Cycles. `raw.mjs <bake>` writes normalised PNG previews of the passes (`raw_key.png`, `raw_sky.png`).

4. **Pack and write the module** (Node):

   ```bash
   node pack.mjs <bake> 1152 128        # strip.bin, strip.json (KEYMAX, SKYMAX), preview.png
   node module.mjs <bake> ../../../src/ui/effects/breathing/worlds/aurora-ranges-data.js
   ```

   `module.mjs` stores the strip as four planes (R, G, B, A), each row by row from the bottom,
   every byte as its difference from the one before it in the plane (mod 256), then zlib, then
   base64 (about 130 KB compressed, 174 KB as text). The larger strip resolves the gullies
   against the brighter snow without another texture lookup.

## Helpers

- `png.mjs`: a minimal PNG writer for the previews.
- The bake folders (the seven earlier trials and the shipped eighth) are not kept in the repo: the
  commands above remake them.

## Checking a new bake

Capture the world in the playground
(`/playground.html?effect=breathing&world=deep-relaxation&mood=<0..3>&breath=<0|1>&maxFps=30`, at
1920 x 1080, full and empty) and judge the ranges at 1080p: they must sit well below the curtains in brightness, the snow lit only faintly on the faces
toward the left, the rest in deep blue shade, the far range hazier. Then the unit tests
(`tests/unit/breath-worlds.test.js` and `breath-aurora.test.js` build the world, which decodes the strip).
