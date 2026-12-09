# Spring at 400 fps on High (2026-12-09)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Spring reaches the bar.** The worst window goes from 335-342 to 404-409 fps, and rest from
363-372 to 421-427, with nothing to see of it in the picture. Every tier from Medium up is faster;
Minimal and Low measure the same.

Branch `perf/fleet-400-spring-mist` (it holds the first day's `perf/fleet-400-spring`), with main
`61e78d6cf` merged. Measured on the record's machine in Performance mode, on AC, lid open, GPU power
limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-sp3-ab`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 372 | 357 | 342 |
| main, round 2 | 366 | 352 | 337 |
| main, round 3 | 363 | 350 | 335 |
| **branch**, round 1 | **427** | **420** | **409** |
| **branch**, round 2 | **425** | **417** | **407** |
| **branch**, round 3 | **421** | **414** | **404** |

No run throttled. The three rounds an hour earlier, on the build from before main was merged
(`opt-sp2-ab`; the merge changes nothing Spring loads but a comment): main 364-379 / 351-363 /
336-348, the branch 426-434 / 420-425 / 409-416.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.21 / 0.05 %, branch 0.00 / 0.37 / 0.05 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch in the same hour (`opt-sp2-tiersA`,
`-tiersB`). In order. Minimal and Low have none of what changed:

| | main | branch |
|---|---:|---:|
| Minimal | 1188 / 1188 / 1175 | 1178 / 1201 / 1199 |
| Low | 1102 / 1093 / 1043 | 1118 / 1109 / 1095 |
| Medium | 642 / 633 / 611 | 751 / 732 / 699 |
| High | 368 / 353 / 339 | 430 / 421 / 411 |
| Ultra | 268 / 259 / 243 | 317 / 310 / 303 |
| Extreme | 207 / 199 / 186 | 242 / 235 / 229 |

GPU time per pass, milliseconds a frame (timestamp queries in the game, `opt-sp2-probeA`, `-probeB`;
the profile runs at about 60 frames a second, where the paced passes are still drawn on every frame,
so it shows less than the uncapped frame gains):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 2.16 | 1.97 | 2.38 | 2.03 |
| the spray's map (half size, one sample), each time it runs | - | 0.05 | - | 0.09 |
| the bloom's twelve passes, each time they run | 0.09 | 0.10 | 0.09 | 0.09 |
| the shafts' light map (half size; one frame in seven of this storm) | - | - | 0.01 | 0.01 |
| the canvas | 0.08 | 0.08 | 0.11 | 0.10 |
| **all** | **2.33** | **2.19** | **2.57** | **2.32** |

## What changed

**1. The fall's spray is drawn into a map of its own** (`spring-mist.js` `MIST_MAP`, `useMap`,
`renderMap`; `spring-post.js`). The spray is 360 soft puffs, and where the fall's tongues land they
lie a hundred deep. In the scene each of those layers was blended into all four samples of every
pixel it covers; a flood swells every puff, and that blending was the whole of a storm's extra cost.

Where the scene is multisampled (High, Ultra and Extreme with anti-aliasing on) the post chain now
draws the puffs into a single-sampled map at half the frame's size: a quarter of the pixels with one
sample each, a sixteenth of the blending. The map holds the puffs blended over nothing (colour times
cover, and the cover), so one triangle over the frame lays it over the scene as the same sum. That
triangle stands where the puffs stood in the scene's order, after the spray bow and before the air's
down and the motes, and it draws nothing where there is no spray. The bloom, the shafts and
everything drawn after the spray see the same scene as before.

The map has no depth buffer. Each puff reads the scene pass's own depth at its pixel and is hidden
behind what stands in front of it; where it meets the land it fades over 0.6 m, where the depth
test cut it in a line. The map is drawn before the scene, so the depth is the frame before's, and
it is drawn at the paced passes' rate (below): the cloud drifts a small part of a pixel between two
frames. Its first drawing follows the scene's first, when there is a depth to read.

On Minimal, Low and Medium, and with anti-aliasing off, the puffs are drawn in the scene as before:
there the scene has one sample, and a pass more would cost more than it saves. If the post chain
goes away (or fails to build), the puffs go back into the scene.

In the playground (1964 × 1227, High) the scene and the map together fall from 2.40-2.45 ms to
2.19-2.23 in a flood and from 2.16-2.19 to 2.10-2.15 at rest at midday; the whole frame, with the
pace on, from 2.75-2.79 ms to 2.51-2.63 in a flood. The game gains more: in the hours the bench
runs in, the cloud at the fall's foot is larger on the screen.

**2. The bloom and the shafts' light map are drawn at their own pace**: at most 120 times a
second, and at once when the lens has moved half a pixel (`src/themes/shared/paced-passes.js`, the
same file as on the other branches of this pass; `spring-post.js`). Up to a display rate of 120 Hz
nothing changes. Above it the scene is still drawn on every frame and the soft light over it is at
most 8 ms old. The bloom's boost, the flash and the shafts' march are in the output pass and follow
every frame as before.

This is more on Medium than on High: on Medium the frame is short enough that the thirteen passes'
cost on the CPU counts, on High the frame waits for the GPU and only their GPU time is saved.

**3. Nine of the river's twenty-six noise reads are filtered plainly** (`spring-river.js`,
`spring-tsl.js` `createNoiseTexture(data, { plain: true })`). Spring's noise texture is sampled
with an 8× anisotropic filter, chosen for the ground's far detail. The river reads the same
texture, and from the knoll it is seen edge-on, where every filtered read costs up to eight taps.
**That filter was 0.32 ms of the frame**: with the whole river filtered plainly the playground's
frame fell from 2.68 to 2.36 ms, and the ground, the fall and the forest together showed no gain
from the same.

The river without the filter is visibly softer, so each group of its reads was captured alone
without it against the picture as shipped (difference in levels of 255):

| the river's reads | reads | mean | most | pixels over 8 levels |
|---|---:|---:|---:|---:|
| the boil's froth | 1 | 0.000 | 1 | 0 % |
| the mirrored skyline (the fells' ridge, the banks' crowns) | 4 | 0.015 | 26 | 0.005 % |
| the metre-wide foam rafts | 4 | 0.033 | 35 | 0.06 % |
| the foam's lines | 4 | 0.067 | 74 | 0.16 % |
| the fine churn | 6 | 0.169 | 111 | 0.61 % |
| the ripples (the surface's tilt) | 4 | 0.247 | 72 | 0.52 % |

The first three now read a second copy of the noise without the filter. The lines, the churn and
the ripples keep it, as do the boil's three reads where the tongues land.

**4. The meadow's plants work out the air at their vertices** (`spring-meadow.js`,
`spring-light.js` `aerialAt`). The haze and the mist between the eye and a blade of grass or a petal
are the same all over it; they were worked out again at every pixel (two exponentials and the sun's
glow). They are now two varyings, and a pixel only applies them.

## What changed in the look

Nothing to see. A capture of the branch at a fixed moment differs from main's by a mean of 0.07 to
0.17 of 255 and by more than 8 levels in 0.05 to 0.1 % of its pixels: at rest, in a line clear, a
four-line flood, a perfect clear, on Ultra, on the WebGL2 backend, on Minimal and in a portrait
frame (`opt\spring\shots\w3-*-main.png`, `-work.png`, difference maps `w3d-*.png`). Those pixels are
on the water, from the nine reads; at three times the size, where it differs most, I could not tell
the two apart (`pair-river-worst-3x.png`, main left).

The spray's map alone, the same build with the map and with the puffs in the scene
(`opt\spring\pg\m2-*-map.png`, `-direct.png`): a mean of 0.04 to 0.13 of 255, and no more than 19
pixels of a frame over 8 levels. At six times the size the cloud's edge against the knoll is the
same (`m1-pair-edge.png`, the puffs in the scene left). What differs in principle: the cloud is
drawn at half the frame's resolution (it has no detail finer than that), and a puff fades into the
rock it meets instead of ending in a line.

The console is clean on both backends.

## Where the frame's time goes

What the scene costs, measured in the playground at rest on the first day (of 2.2 ms):

| | ms |
|---|---:|
| the river's shading (a flat colour in its place) | 0.47 |
| the meadow: the grass 0.25, the flowers 0.23, each half shading and half geometry | 0.48 |
| 4× multisampling (the scene without it) | 0.50 |
| the trees | 0.17 |
| the ground's shading | 0.09 |
| the mist, the motes and the birds at midday's rest (more in a storm and at a low sun) | 0.08 |

In a flood, with the puffs in the scene: the spray 0.27 ms and the river 0.41; the fall's water and
the other effects measure nothing.

## Measured and dropped

- **The ground drawn before the river** (the order before commit `7d7897433`): slower, the scene
  2.30-2.35 ms against 2.20. The ground under the water costs more than the water hidden behind
  the knoll.
- **The ground in two parts, the dry ground before the river and its bed after**: no gain (2.21
  against 2.19). The meadow's grass, drawn first, already hides the water at the knoll's foot.
- **Coarser rows in the river's mesh.** Its rows are 0.3 to 0.5 m apart and a tenth of a pixel
  tall where the river runs away from the eye, and thin triangles are shaded with a lot of waste:
  three times coarser saves 0.13 to 0.19 ms. But the rapids' standing waves (3.6 m long) and a
  surge's front (1.8 m) need the rows they have. Where neither runs, beyond the last waves, the
  gain is 0.03 ms.
- **The flowers' game-light loops** (eight patches a vertex): free. The frame is the same without
  them, and so is High without its eight flower patches.
- **The whole river at a 4× filter**: 0.20 ms, the far water a touch softer
  (`pair-river-4x-filter-2x.png`). **At 2×**: 0.28 ms, the foam's lace visibly softer.
- **A puff's empty pixels discarded before their light**: no gain. The spray's cost was its
  blending into the scene's samples, not its shading.
- **The spray's map drawn on every frame**: the whole frame in a flood 2.69-2.71 ms against
  2.51-2.63 at the paced rate.

## Not taken

- **The river's churn, ripples and lines at a 4× filter**: about 0.1 ms more, the far water a
  touch softer. Not needed at the bar.
- **Multisampling on High**: 0.5 ms of the scene. The meadow's blades and the tree lines are what it
  is for.
- **The map's triangle cut to the cloud's place on the screen**: under 0.02 ms; it already draws
  nothing where there is no spray.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-sp3-ab-*` (three rounds, the merged
build), `opt-sp2-ab-*` (three rounds, the build before the merge), `opt-sp2-vsyncA` and `-B`
(240 Hz, with shots), `opt-sp2-tiersA-*` and `-tiersB-*`, `opt-sp2-probeA-passes` and
`-passes-storm` (main), `opt-sp2-probeB-passes` and `-passes-storm`; `builds\sp-w3` (the branch,
merged), `builds\sp-w2`, `builds\main-61e78d6cf`. The first day's runs: `opt-sp-ab1-*`,
`opt-sp-vsyncA`, `-B`, `opt-sp-tiersA-*`, `-tiersB-*`, `builds\sp-w1`, `builds\main-59bd3d4da`.
`opt\spring\pg\probe-*.txt` (the playground probes: `1`, `2` the parts, `3`, `4` the ground's order,
`6`, `7` the meadow and flat colours, `8`, `9` the river's rows, `11` to `15` the filter, `16` the
first day's branch against main, `30` to `34` a flood's parts, the flower patches and the puffs'
discard, `40`, `41` the spray's map), `opt\spring\shots\` and `opt\spring\pg\` (captures and
difference maps, and the pairs named above) and `opt\spring\patch\` (`p2`, `p3`, `p4`: the first
day's change; `p6` to `p10`: the spray's map; `p1`: the ground in two parts and `p5`: the puffs'
discard, dropped). The game's shots at the same moments are in
`bench-out\perf-lidopen-high-vsync\shots\` (`spring.rest.opt-before.jpg` and `.opt-after.jpg`, and
the same for `storm`).
