# Thermal Bloom at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

Branch `perf/fleet-400-thermal-bloom`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, two rounds (`opt-tb-ab11`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 349 | 276 | 239 |
| main, round 2 | 339 | 271 | 235 |
| branch, round 1 | 617 | 480 | 431 |
| branch, round 2 | 623 | 485 | 440 |

No second of thermal slowdown in any cell; the GPU peaked at 72 to 79 °C.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 2.96 / 8.23 %, branch 0.00 / 0.26 / 0.05 %.

The tiers on the branch, rest / storm 1 / storm 2: Minimal 2309 / 1752 / 1586, Low 1526 / 1180 / 1012,
Medium 800 / 633 / 562, High 614 / 500 / 446, Ultra 302 / 245 / 214, Extreme 211 / 175 / 151. Still in
order. The baseline's worst windows on Ultra and Extreme were 141 and 94.

GPU time per pass, milliseconds a frame (timestamp queries in the game):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene | 1.80 | 0.76 | 2.42 | 1.28 |
| the steam's march (a reduced target) | 0.38 | 0.16 | 0.83 | 0.31 |
| the output pass | 0.17 | 0.15 | 0.16 | 0.14 |
| FXAA | 0.06 | 0.05 | 0.05 | 0.05 |
| the bloom chain | 0.09 | 0.12 | 0.11 | 0.09 |
| **all** | **2.51** | **1.24** | **3.57** | **1.87** |

## What changed without changing the picture

Nearly all of the gain. A playground capture of the branch before the two changes of look below differs
from main's only inside the marched steam, and there faintly (at rest: mean 0.09 of 255, a quarter of a
percent of the pixels by more than 2 levels, none by more than 24), because the march now takes its
steps in slightly different places. The ground, the Stair, the sky and the effects are the same pixels.
That build measured 570 fps at rest and 440 / 388 in the storms (`opt-tb-ab8`, one round).

- **The ground pays for a thing only near it.** A plume's shadow, a lock's bloom, a pool's rim, a
  snag's shadow, the snow and the wet zones each touch a small part of the basin, but every pixel of it
  ran all of them. The world now writes where each can reach (a plume's shadow under this hour's sun and
  wind, a bloom's fan and tail, one circle round each side's blooms) and the ground tests that first.
- **The steam's march tests a box first.** Each body of steam stands in a box the world works out once a
  frame; a ray that misses it pays for one test. Inside it the ray is cut to the body's own round shape,
  takes as many steps as its path through the body is long, runs only the code of that body's kind, and
  skips the finer noise where the coarse billow is already too thin to show.
- **The Stair's seal marks run on their own tier.** A cleared row's marks were worked out on every pixel
  of the Stair; now only on the tier they lie on and the one above.
- **Steam that cannot show is not drawn.** On the tiers where the post marches the steam, the old plume
  sheets and devil lathes had an opacity of exactly 0 and still ran their noise on every fragment. They
  now fold away. The ground mist works out its light only where there is mist.

## What changed in the look

Two steps, both on High only, to lift the heaviest storm from 388 to 431-440 fps:

1. **The steam is marched at 0.42 of the frame's size, not 0.50.** It is still drawn back at full size
   through the depth-aware filter. On the same build a capture differs by a mean of 0.47 of 255 (0.5 %
   of the pixels by more than 8 levels), along the steam's edges and the line of the horizon.
2. **High's pixel ratio is 1.10, not 1.15.** The frame is 1878 × 1173 on this display instead of
   1964 × 1227 (Medium is 1.0, Ultra 1.35).

Before and after from the game at the same moments, in
`bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\`:
`thermal-bloom.rest.opt-before.jpg` and `.opt-after.jpg`, `thermal-bloom.storm.opt-before.jpg` and
`.opt-after.jpg`; and side by side at full size in `bench-runs\theme-fleet-2026-12\opt\thermal-bloom\shots\`
(`pair-rest-stair.png`, `pair-rest-far.png`, `pair-storm-steam.png`). Judged at full size: the Stair's
edges, the far basin and the steam read the same in both.

One thing both builds show: where thick steam is in shadow, the march's dither is faintly visible as a
fine dot pattern. It is on main too, and no stronger on the branch.

## Tried and dropped

- Skipping the ground's work under the Iris's water: the same picture, but slower (0.60 to 0.68 ms).
  On this GPU a large block of shading inside one branch costs time by itself.
- A tighter footprint for each bloom (a disc and a box): the same picture, no gain. Live blooms are
  wide and short, so the loose bound was already close.
- The ground mist's sheets cut to the disc the mist lives in: no gain.

Every gate above was kept only after it measured faster. An estimate of the work a gate skips was not
a reliable guide on this GPU.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-tb-ab11-*` (the A/B),
`opt-tb-vsync11-A` and `-B` (240 Hz, with shots), `opt-tb-tiers11-*`, `opt-tb-w11-passes` and
`-passes-storm`, `opt-tb-before-passes` and `-passes-storm` (main); `builds\tb-w11` (the branch as
measured), `builds\main-59bd3d4da`; `opt\thermal-bloom\pg\` (playground captures and difference maps).
