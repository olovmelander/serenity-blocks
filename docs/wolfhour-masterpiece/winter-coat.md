# Wolfhour · Winter wolves and the cottage across the valley

Visual audit and implementation review, December 12, 2026. The [November pass](../WOLFHOUR_MASTERPIECE_2026-11.md) established the five hours, the geography of the valley and the pack's roles. This pass keeps those foundations.

![The pack and the lone wolf singing under the aurora, with the cottage across the valley](winter-chorus.png)

## What changed

| Area | Finding from the original frame and motion review | Change |
| --- | --- | --- |
| Wolves | The silhouettes read at a distance. In motion, rounded joints, uniform contours and thin edges gave away the capsule construction. | A skinned winter coat has a deep chest, a tapered muzzle, mobile jaw and ears, individual toes, a jointed brush and guard hairs. A silver edge catches the shoulders and back. The original silhouettes remain available if the mesh cannot load. |
| Paw contact | During speed changes, the moving root could carry a planted foot with it. A sudden change from stalking to running also disturbed the tail. | Use the stance point on the ridge for each loaded paw, ease the swing, solve the limbs against the crest and blend the exit from the stalk. Soft projected shadows and fading prints use the same positions. |
| Life on the ridges | The fixed opening positions, coats and action clocks made return visits familiar. Large calls depended too much on scoring. | Seed the casting and timings each time the theme is created. Vary groups, spacing, routes and coats. Mix quiet two-way calls into watching, sniffing, resting, play, pounces, trots and lopes. Reserve the full response for big plays. |
| Cottage and scale | The original warm dot sat just below the lone wolf on what looked like the same slope. That made even a normal-sized wolf look enormous. | Put the cottage on a separate wooded hill across the mist. A snow path narrows towards the porch. Firs, a fence, a chimney, smoke and lit window frames establish scale. Near snow overlaps the hill and the layers move separately. |
| Snow, rock and forest | Broad plain crests and repeated triangular trees lost detail in the dark foreground. In portrait, the hills crowded the wolves. | Vary the peak profiles and depth of the snow, break up the pine outlines, add firs around the clearing and reshape the foreground for narrow screens. The wolf solver and trees use the same relief. |
| Sky and hours | The cratered disc was worth keeping. Faint clouds and a sparse starfield made long quiet stretches feel still. | Strengthen scattered moonlight, passing cloud banks, star depth, the folds of the aurora and mist between ranges. The shared clock carries the valley from silver through midnight, grey dawn, alpenglow and gold. Each step takes 100 seconds and levels also advance it. |
| Board and UI | The score panel hid part of the constellation. Long bright trails competed with the next piece. | Place the constellation above the panel, keep bright accents near the sides, taper the block glow and keep the shared board layout and tested piece colours. |

## Event cues

| Moment | Visible response |
| --- | --- |
| Lock and hard drop | A short frost glint on lock. A fountain of falling sparks on hard drop. |
| One, two and three lines | A single arc becomes paired arcs, then a fan of stars. |
| Four lines | The pack lifts its muzzles in sequence, the lone wolf answers, the summit wolf rises and a wolf constellation forms over the valley. |
| Combo, twist and back-to-back | Braided trails, a rising spiral of snow and crossing gold echoes respectively. The lone wolf answers a back-to-back. |
| Hunt, summit visit and meteor impact | A group crosses the near ridge, a pale wolf climbs into view, or debris radiates from the impact point. |
| Level and fever | Stars turn as the light shifts with the level. Fever calls the pack into the chorus. |
| Perfect clear | An ice crown opens around the moon above the chorus and aurora. |
| Game over | Settling snow quiets the scene. |

![A forced perfect clear in the running single-player game, with the score panel, next queue and board visible](winter-game.png)

## Asset workflow

The game uses the checked-in assets under `src/themes/wolfhour/assets/`. To regenerate them, run `node scripts/blender/wolfhour/pose-library.mjs` from the repository root. Then run the following in Blender MCP, setting `ROOT` to the checkout.

```python
from pathlib import Path
ROOT = Path(r'C:/repos/serenity-blocks')
for name in ('wolf.py', 'cottage.py'):
    path = ROOT / 'scripts/blender/wolfhour' / name
    exec(compile(path.read_text(encoding='utf-8'), str(path), 'exec'), {'ROOT': ROOT})
```

The scripts build separate scenes and write `Winter Wolf.blend` and `Winter Cottage.blend` under `artifacts/wolfhour/`. The wolf file has a 685-frame, 24 fps action with timeline markers. It previews the same pose solver the game drives procedurally. The game places the root and solves the legs on live terrain.

The pack shares a 675,820-byte bind mesh, a material and 25 bone definitions. Each wolf has its own pose. The full model uses 25,940 triangles. The reduced mesh uses the first 9,320 triangles, omitting fine guard hairs. The 1,584-triangle cottage has a separate firelight coefficient for each surface. The projected shadows, modeled fur and instanced star trails avoid additional shadow passes, hair simulation and a draw per spark.

## Repeatable checks

Run `npm run dev:playground` and open one Wolfhour view at a time. Append a query below to `http://localhost:5173/playground.html?effect=wolfhour&maxFps=30&seed=8367&pointerX=0`. Wait for `window.__PLAYGROUND_READY__ === true` before capture.

| Query | Inspect |
| --- | --- |
| `&t=32.4` then `&t=34.9` | Lone wolf and answering leader |
| `&t=30&zoom=3&zoomX=634&zoomY=-365` | Paw contact and prints on the right |
| `&t=6.3&event=dash&eventAge=6` | Running group |
| `&t=18&event=perfect&eventAge=3.1` | Full response under the moon |
| `&t=18&quality=Minimal` | Reduced mesh and lighting |

Use `wolfhourSeed=8367` in the game to repeat the casting. The review used the playground and actual game on WebGPU and WebGL2, including portrait viewport and Minimal checks in the playground. The game captures use triggered theme events. No WebGPU validation errors appeared.

The focused run passed 384 tests in 19 files, plus type checking, theme lifecycle, import boundaries, palette, production bundle and boot closure checks. The isolated production build skipped copying the shared public directory.

Two 5.2-second WebGPU playground samples at High, 1280 × 720, with a 30 fps cap during the perfect-clear sequence gave a median frame interval of 33.3 ms. CPU p95 was 4.2 and 2.4 ms respectively. The first run had a 125.6 ms hitch. The second peaked at 37.6 ms. These measurements cover the capped desktop playground only. Portrait screenshots use viewport emulation.
