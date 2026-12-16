# Vesper Chrysalis • emergence rig and landscape

Original geometry, weights and animation authored for Serenity Blocks using Blender MCP.
No downloaded geometry, textures, motion clips or external runtime dependencies.

## Rebuilding the performance

1. From the repository root, run `node scripts/blender/vesper-cut.mjs` with Node 24.
   This writes the procedural shell's rest triangles to `.artifacts/vesper/cut.json`.
   Rerun this step if the cut, diadem or vertex ordering changes.
2. Run the following in Blender MCP's interactive Blender session in Object Mode.
   Substitute the absolute repository path for `root`. The script makes its own
   scene and restores the active scene after exporting.

```py
from pathlib import Path
from runpy import run_path
root = Path("C:/Users/olovm/repos/serenity-blocks")
result = run_path(str(root / "scripts/blender/vesper_emergence.py"),
                  init_globals={"ROOT": str(root)})["result"]
print(result)
```

3. Review `.artifacts/vesper/Vesper.blend` and the regenerated `emergence.json`.
   The Blender scene shows the skin, weights, folded pose, valve motion, drying
   strokes and flight cycle. Its materials are guides. Game lighting, markings,
   the camera-relative flight, spinning filaments, scales and dissolution are
   rendered by the theme. Only the JSON ships with the theme.

## Data layout

Each indexed butterfly vertex stores XYZ, membrane angle and distance, region,
two bone indices and the weight of the second influence. Positions, membrane
coordinates, weights and matrices are signed integers in units of 1/10000.
`flight` holds frames 1–200, sampled from the evaluated pose relative to the
thorax. `split` holds frames 24–73 relative to the stem. Both use three affine
rows per joint. `valves` assigns a hinge to every rest triangle in the shell.
`tips` identifies the same four vertices the GPU draws and the flight uses
to place scales and keep the tails above the water.

The armature has 14 animal joints and seven shell joints. The animal has
3,812 vertices and 6,964 triangles. The shell's six panels are cut from its
360 original triangles, including the stalk and diadem.

## Lake shores

The two banks are original Blender geometry for this theme. Rebuild them
in Blender MCP with the same `root` and `run_path` as above. The script uses a
detached BMesh and leaves the open scene untouched.

```py
out = root / "src/themes/vesper-chrysalis/assets/bank.json"
print(run_path(str(root / "scripts/blender/vesper_banks.py"),
               run_name="__main__", init_globals={"OUTPUT": str(out)})["result"])
```

`vertices` stores X, Y, Z in centimetres followed by a material number.
0 and 1 are rock. 2 through 4 are quartz. `faces` contains triangle indices.
The detailed mesh has 4,888 vertices and 7,240 triangles across both banks.

## Sky and mountains

From the repository root, run `python scripts/vesper-atmosphere.py` with
NumPy and SciPy installed. The script generates `dusk.dat` from seeded
density and height fields. All data is original. The file is a gzip stream
of four planes of byte differences. Sum each plane modulo 256 and interleave
them to recover 2,048 × 704 RGBA8 texels in linear space. Rows 0–415 encode cloud opacity,
direct and diffuse light. Rows 416–703 hold terrain depth, sunlight, snow
and coverage. The theme sets the sky colours, wind and lighting at runtime.
