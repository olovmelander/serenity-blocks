# Sunfall visual audit · 12 December 2026

[In play](sunfall-overhaul/gameplay.jpg) · [Perfect clear](sunfall-overhaul/perfect-clear.jpg) · [All reactions](sunfall-overhaul/events.jpg) · [Portrait](sunfall-overhaul/portrait.jpg) · [WebGL2](sunfall-overhaul/webgl2.jpg)

![The original view and the new garden, both at 40 seconds on High](sunfall-overhaul/comparison.jpg)

## What changed

The existing [cave](SUNFALL_VISUAL_OVERHAUL_2026-10.md) and [living canopy](SUNFALL_LIVING_DOLINE_2026-11.md)
already put the main opening to the left of the board and a second pool of light deep
in the passage on the right. Keeping that arrangement left room for the playfield
and made it possible to give each side a different role in a clear.

| Area | Finding from the original captures | Treatment |
| --- | --- | --- |
| Cave | The ceiling was largely flat in silhouette. In the distance the rock and the air had much the same value. | Folded limestone hangs from the roof. Wet ridges, deeper joints, cooler reflected light and the blue recess at the end of the passage separate the planes. |
| Skylight | The bright cut had a thin row of trees and bare hanging strings. | Shrubs cling to cracks below the rim. Overhanging leaves and ferns break up the lip and frame the backlit lianas. |
| Sunlight and dust | The column often read as a single glowing surface. The tiny particles disappeared in the brightest part. | Moving gaps in the foliage split the beam into uneven shafts. Dust drifts through them at different speeds and catches the light at a minimum screen size. |
| Floor | Similar green mounds competed with the lit patch. The foreground corners were empty. | Deeper contact shadows, yellow-green moss, groups of folded wildflowers, large fronds, orchids and feeding butterflies establish scale. Tufts open in patches with the moving sun. |
| Vines | Straight stems cut across the sun. Several strands left the frame on a phone. | Curved stems, tendrils, shaded leaf veins and denser sprays move with the breeze. Vines and flowers reframe on resize. The landing row comes from the live playfield. |
| Mist and colour | A pale veil flattened the cave. The far light looked much like the near one. | Low moving wisps, denser banks, drifting steam and blue light in the far passage retain depth as the sun moves from rose-gold to green, silver and amber. |
| Board and HUD | Glare suppression had no live card bounds. The generic panel colour sat apart from the cave. | Measure visible cards and the score panel on layout changes, then attenuate glare, flash and grain there. A dark teal well, mineral-green edges and warm queue accents retain the existing seven solid piece colours. Special modes and danger keep their own styling. |
| Continuity | A restart could inherit a waterfall, heat and shoot history. The record of older shoots grew with play. | Reset the event state and return to the opening sun position on a new run. Keep ambient time flowing. Reuse bounded growth and butterfly slots. |

![Four combinations of sun and weather](sunfall-overhaul/light.jpg)

The five sun positions blend continuously, taking 74 seconds per step. A level
advances the light another step. The first weather interval lasts 48 seconds.
Later intervals last 34–58 seconds and include an 11-second transition. Clear
air, mist, showers, steam and cloud follow a different clock from the sun.
Cloud shadows also cross the opening independently. Play changes the rain,
the wetness of the rock, motion and the number of open shafts. Reduced motion
keeps the changing daylight, removes camera movement and ambient butterfly
flights, and shortens and thins the event flights.

## What the player sees

![Fifteen moments from the reaction checks](sunfall-overhaul/events.jpg)

| Moment | Visual cue |
| --- | --- |
| New game or replay | The cloud opens, flowers catch fresh light and fireflies brighten briefly. |
| Lock | A coloured blossom and young leaves open on the landing side at the occupied rows. The new growth slowly greens. |
| Hard drop | The vine snaps, shaking off a spray of glinting drops that fall under gravity. The following lock uses the same planting. |
| Single | Petals fall from the row and a low ring of pollen follows a band of opening flowers. |
| Double | Jade butterflies skim a higher pollen wave. |
| Triple | A larger amber flight rises above the moss. |
| Four lines | A curtain of water falls from the opening. Spray and a delayed rainbow spread across the pool. Repeated clears sustain the fall. |
| Cascade | Successive ripples, ivory butterflies and another opening in the light mark each wave. |
| Combo | The ceiling admits more shafts, up to seven. |
| Combo release | The shafts recede as mist and a broad plume of seeds rise together. |
| Back-to-back | Up to three narrow waterfalls build at the rim and the far passage answers with more light. |
| Twist | Leaves and two intertwined streams of sparks climb the column. Each cleared line turns the fringe by 15 degrees. A spin without a clear turns it half a step. |
| Level up | White birds leave the canopy as a passing shadow reveals a new sun angle. |
| Perfect clear | Light, flowers in all seven piece colours, falling petals and a mixed swarm of swallowtails rise on both sides. A rainbow from a four-line clear can continue underneath. |
| Game over | The opening darkens, the butterflies withdraw and falling leaves give way to cool firefly light. |

## Assets and reproduction

[Blender source](../scripts/blender/sunfall_garden.py) builds the fern, leaf, orchid,
flowstone and swallowtail as unlinked meshes. Blender computes the triangles and
normals. The theme loads the [indexed meshes](../src/themes/sunfall/assets/garden.json)
with its own module. Each population uses one instanced draw. The flight buffers
change on a new flight or a reset. Wing motion, pollen arcs and flower opening
run in the shaders.

Run `npm run dev:playground` and open
[the live sequence](http://localhost:5173/playground.html?effect=sunfall&demo=1&maxFps=30).
For a still, use `playground.html?effect=sunfall&maxFps=30&hud=0&t=40` and append
the desired controls. Wait for the playground and the cave assets to settle.

| View | Extra controls |
| --- | --- |
| [Resting chamber](sunfall-overhaul/sunfall.jpg) | High at 1280 × 720, no extra controls |
| [Waterfall](sunfall-overhaul/waterfall.jpg) | `&station=0&weather=steam&event=quad&eventAge=2` |
| Amber mist | `&station=4&weather=steam` |
| Twist without a clear | `&event=twist&lines=0&eventAge=0.45` |
| Cascade | `&event=cascade&weather=shower&eventAge=1.7` |
| Back-to-back | `&event=b2b&b2b=2&eventAge=1.25` |
| Perfect clear | `&event=perfect&station=0&eventAge=1.95` |
| Reduced motion | `&event=perfect&reduce=1&eventAge=2` |
| [Picker disc](../src/themes/sunfall/sunfall-theme-icon.png) | 512 × 512 with `t=22`, `&icon=1&station=0&weather=clear&event=quad&eventAge=1.95`, using the existing circular alpha mask |

## Verification

Chrome DevTools MCP captures cover WebGPU and WebGL2, all six quality presets,
a 390 × 844 portrait viewport and the single-player game at 1440 × 810,
1280 × 720 and 430 × 932. In each live game, five keyboard hard drops
registered five locks. The waterfall and perfect-clear screenshots replay the
theme reactions over that stack so the pieces, ghost, queue and score can be
judged under maximum light. The score reflects the actual play. The final
playground captures had no console errors. The game also reported an existing
form-label issue and a Windows adapter preference warning.

The Sunfall tests exercise both shader targets and their existing size limits,
mesh indices and instance counts, flight colours, repeated snapshots, reduced
motion, bounded storage, restart state, portrait alignment and HUD masks. The
selected 21 suites passed all 472 tests, including 120 specific to Sunfall.

### Animation check

Two live playground runs covered the 38-second reaction sequence on High at
1280 × 720, pixel ratio 1, using Chrome WebGPU on NVIDIA Blackwell. The
playground was capped at 30 FPS. Its profiler retained 1,200 frame intervals
and 43 resolved GPU timestamps in each run. These figures describe the moving
scene on this desktop. The light, camera and draw set change during the script.

| Run | Median frame | 95th percentile | 99th percentile | Longest frame |
| --- | ---: | ---: | ---: | ---: |
| 1 | 33.3 ms | 33.8 ms | 37.0 ms | 49.2 ms |
| 2 | 33.3 ms | 34.3 ms | 36.8 ms | 70.8 ms |

The profiler's default dropped-frame counter assumes a 16.7 ms budget, so
the table uses the measured intervals. The longest interval in the second run
exceeded two frames at the cap. These checks preceded the last shader portability
and portrait framing adjustments. Uncapped play, integrated GPUs and physical
phones remain unmeasured.
