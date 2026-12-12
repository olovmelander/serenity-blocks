# Waves Asset Attribution

## The sea life (`sea-life.glb`)

Six animals in one file: a bottlenose dolphin (also drawn small as a calf), a spinner dolphin, a
humpback, an oceanic manta, a green turtle and a shearwater. They are generated,
not captured: `scripts/blender/waves_sea_life_assets.py` draws each one in headless Blender from
numbers (`scripts/blender/waves_sea_life/cast.py`: a body as a chain of ellipsoids along a
profile, fins as planforms given an airfoil's thickness, eyes, mouth lines; the humpback, the
manta and the turtle are the Ocean theme's own designs, `scripts/blender/ocean_creatures/cast.py`),
meshes the signed distance field with Blender's bundled openvdb, decimates it, and writes for
every vertex what it is (along the body, which part, how far out along its fin, where that fin
turns from, ambient occlusion and two pattern masks) for the theme's shaders, which swim and
paint them (`src/themes/waves/waves-fauna.js`). There is no skin, no texture and no animation
clip in the file. No photograph, scan or third-party model is involved, so there is nothing to
attribute. Regenerate (about a minute and a half) with

    blender --background --factory-startup --python scripts/blender/waves_sea_life_assets.py -- \
        [--out src/themes/waves/assets/sea-life.glb] [--only bottlenose,spinner] [--review <dir>]

The cast was built with Blender 5.2 on 2026-11-17. The bottlenose was revised in Blender 5.2.2
on 2026-11-26. Its swept dorsal fin stands clear of its back during the sunlit crossing. Its
mesh used 5,200 triangles. On 2026-12-12 both dolphins gained lower pectoral fins and wider,
swept flukes with a deeper notch. The Blender 5.3.0 build has 5,198 triangles for the
bottlenose and 3,400 for the spinner.
