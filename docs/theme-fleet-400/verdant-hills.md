# Verdant Hills at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

Branch `perf/fleet-400-verdant-hills`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, uncapped, average fps per window. Two builds of the branch were measured: one with
the two changes that leave the picture alone, and the final one, which also draws High at 1.15 times
the window's pixels instead of 1.25.

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 312 | 307 | 290 |
| main, round 2 | 305 | 303 | 290 |
| main, round 3 | 306 | 302 | 293 |
| main, round 4 | 304 | 295 | 288 |
| branch at 1.25, round 1 | 412 | 401 | 384 |
| branch at 1.25, round 2 | 424 | 404 | 391 |
| **branch (final, 1.15)**, round 1 | **448** | **434** | **411** |
| **branch (final, 1.15)**, round 2 | **444** | **426** | **414** |

Rounds 1 and 2 of main ran beside the branch at 1.25 (`opt-vh-ab1`, `opt-vh-ab1b`), rounds 3 and 4 beside
the final branch (`opt-vh-ab2`). No run throttled: the GPU peaked at 71 to 81 °C with no second of thermal
slowdown.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.00 / 0.47 %, branch 0.00 / 0.31 / 0.00 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-vh-tiersA`, `-tiersB`).
In order, and each one faster than main's:

| | main | branch |
|---|---:|---:|
| Minimal | 1812 / 1424 / 1134 | 1899 / 1498 / 1179 |
| Low | 1013 / 913 / 823 | 1277 / 1085 / 867 |
| Medium | 567 / 504 / 515 | 724 / 623 / 535 |
| High | 304 / 298 / 286 | 449 / 426 / 414 |
| Ultra | 242 / 238 / 229 | 337 / 327 / 313 |
| Extreme | 182 / 178 / 173 | 260 / 249 / 240 |

Only High's pixel ratio changed; the other tiers gain from the meadow's order and the clouds' pace
alone.

GPU time per pass, milliseconds a frame (timestamp queries in the game):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 2.04 | 1.61 | 2.15 | 1.65 |
| the cumulus march (half size), each time it runs | 0.44 | 0.37 | 0.42 | 0.38 |
| the light between the clouds (half size) | 0.09 | 0.07 | 0.10 | 0.08 |
| the output pass and the bloom chain | 0.15 | 0.14 | 0.16 | 0.14 |
| **all** | **2.72** | **2.19** | **2.82** | **2.24** |

The profile runs at about 60 frames a second, where the clouds are still marched on every frame, so
its cumulus line is the price of one march and its total is a frame at that pace. Uncapped, at 440
frames a second, one frame in six marches: 0.08 ms a frame in the playground, from 0.48.

## What changed without changing the picture

Two things, and they are most of the gain: 305-312 → 412-424 fps at rest.

1. **The meadow is drawn nearest the lens first.** Each draw of grass or flowers went through its plants
   in the order they were scattered, so most blades were drawn and then covered by a nearer one, and
   every one of those wrote its samples into the multisampled frame. The plants are now put in order of
   distance when the meadow is built (`VerdantHillsMeadow.nearestFirst()`), and the depth test spares
   what a nearer blade already covers. The scene pass falls from 2.19 to 1.72 ms in the playground;
   drawn farthest first it takes 3.77 ms. Same plants, same shader, same picture: a capture differs from
   main's by a mean of 0.000 of 255 (a few pixels by up to 16 levels, where two blades tie in depth).
2. **The clouds are marched 75 times a second, not once a frame.** The march of the cumulus is the
   dearest single thing the theme draws (0.44 ms), and its picture changes by a hundredth of a pixel
   between two frames. The dome now looks each of its directions up in the picture last marched, in
   that picture's own lens, so a camera that leans or breathes between two marches still shows every
   cloud where it stands; a camera that turns more than a quarter of a degree, cuts, or changes its
   lens or size marches again in the same frame. At a display rate up to 75 Hz it is a march a frame,
   as before. With the camera still, a capture is the same as main's on both backends (WebGPU mean
   0.001 of 255, WebGL2 0.000). With the last march held and the camera turned 0.22°, it differs from a
   fresh march by a mean of 0.19 of 255 (0.03 % of the pixels by more than 8 levels), against 24.9 for
   not following the turn at all.

## What changed in the look

One step, on High only, for the last 9 to 16 fps of the worst storm (384-391 → 411-414):

- **High's pixel ratio is 1.15, not 1.25.** The frame is 1964 × 1227 on this display instead of
  2135 × 1333; the grass is still multisampled 4×. 1.15 is what most themes draw at on High (Medium is
  1.0, Ultra 1.35). In the game's own shots at the display's size the two frames read the same; enlarged
  twice, the daisies' petals and the far oaks are a touch softer at 1.15. The owner judges it:
  `pair-rest-grass-1x.png`, `pair-rest-grass-2x.png`, `pair-rest-hills-1x.png` and `pair-rest-sky-1x.png`
  (main left, branch right) in the folder named below.

If the finer frame is wanted back, the first two changes alone give 412-424 at rest and 401-404 /
384-391 in the storms: only the second storm misses the bar, by 9 to 16 fps. It is one number in
`src/themes/verdant-hills/verdant-hills-theme.js` (`PIXEL_RATIO_CAP`).

Before and after from the game at the same moments, in
`bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\`:
`verdant-hills.rest.opt-before.jpg` and `.opt-after.jpg`, `verdant-hills.storm.opt-before.jpg` and
`.opt-after.jpg`; and side by side at full size in `bench-runs\theme-fleet-2026-12\opt\verdant-hills\shots\`.

## What the meadow's cost is made of

Measured, because each guess was wrong at first, and the other grass themes will meet the same thing:

- It is **not the shading**. A constant wind, no texture reads in the vertex shader, no shadow-map read
  and no haze in the fragment shader: none of them moved the scene pass.
- It is **not the triangle count** either, once the order is right. Every near blade in 2 segments
  instead of 4 (half its triangles) saved nothing; leaving out the plants outside a 16:10 frame saved
  0.03 ms; the folded seed heads are free.
- It is **what the grass writes into the multisampled frame**: the order it is drawn in (3.77, 2.19 and
  1.68 ms for farthest first, as scattered and nearest first), then the frame's size.

## Tried and dropped

- The oaks' sprays drawn nearest first: 0.03 ms, inside the noise. A crown's sprays shade each other
  little from this side.
- The ground drawn after the meadow, so the grass would hide it: no gain.
- Fewer segments in the far half of the near grass, plants outside the frame left out, a draw of its own
  for the clumps without a seed head: see above, nothing to gain.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-vh-ab1-*`, `opt-vh-ab1b-*` (the branch at
1.25) and `opt-vh-ab2-*` (the final branch), `opt-vh-vsyncA` and `-B` (240 Hz, with shots),
`opt-vh-tiersA-*` and `-tiersB-*`, `opt-vh-after-passes` and `-passes-storm`, `opt-vh-before-passes`, `-passes-storm`,
`-census` and `-census-storm` (main); `builds\vh-w1` (the branch at 1.25), `builds\vh-w2` (the final
branch), `builds\main-59bd3d4da`; `opt\verdant-hills\pg\` (playground probes `probe-*.txt`, captures and
difference maps) and `opt\verdant-hills\patch\` (the experiments, `e*.mjs`).
