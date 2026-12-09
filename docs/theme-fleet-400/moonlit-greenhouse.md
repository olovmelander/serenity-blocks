# Moonlit Greenhouse at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Moonlit Greenhouse clears the bar with no change to its look at any one moment**: the worst
window goes from 311-312 to 461-468 fps, and rest from 377-382 to 597-607.

Branch `perf/fleet-400-moonlit-greenhouse`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-mg-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 382 | 348 | 312 |
| main, round 2 | 377 | 347 | 311 |
| main, round 3 | 377 | 346 | 312 |
| **branch**, round 1 | **607** | **530** | **465** |
| **branch**, round 2 | **605** | **529** | **468** |
| **branch**, round 3 | **597** | **527** | **461** |

No run throttled. The storms gain nearly as much as rest does: a hard drop jolts the lens for a few frames,
and the passes are paced again as soon as it settles.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.31 / 0.21 %, branch 0.21 / 0.10 / 0.00 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-mg-tiersA`, `-tiersB`).
In order, and each one faster than main's:

| | main | branch |
|---|---:|---:|
| Minimal | 1812 / 1757 / 1705 | 2027 / 1941 / 1878 |
| Low | 1507 / 1410 / 1312 | 1675 / 1616 / 1544 |
| Medium | 760 / 703 / 647 | 1215 / 1095 / 993 |
| High | 376 / 343 / 312 | 596 / 527 / 462 |
| Ultra | 239 / 221 / 200 | 376 / 329 / 283 |
| Extreme | 175 / 165 / 149 | 276 / 236 / 202 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the paced passes are still drawn on every frame, so it shows what each costs
when drawn and not its share of an uncapped frame):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 0.86 | 0.86 | 1.12 | 1.12 |
| the march through the air (half size), each time it runs | 0.82 | 0.82 | 0.96 | 0.96 |
| the bloom's twelve passes, each time they run | 0.12 | 0.13 | 0.12 | 0.11 |
| FXAA (full size) | 0.14 | 0.14 | 0.14 | 0.14 |
| the canvas | 0.07 | 0.07 | 0.07 | 0.07 |
| **all** | **2.01** | **2.02** | **2.40** | **2.39** |

Uncapped, at 600 frames a second, one frame in five draws the march and the bloom: their share of
a frame falls from 0.94 to about 0.19 ms at rest.

## What changed

**The march through the air and the bloom are drawn at their own pace**: at most 120 times a
second, and at once when the lens has moved half a pixel (`src/themes/shared/paced-passes.js`, the
same file as on Summer's and Sunbraid's branches).

The march is the house's mist: every pixel of a half-size target walks its view ray in 24 steps and
gathers the moonlight the glazing lets through, the lanterns' glow and the open blooms'. It was the
one pass the fleet record named (0.82 ms of a 2.0 ms frame at rest today, 0.96 of 2.4 in a storm), and
it was drawn again on every frame
though the mist drifts by millimetres a frame and the beams stand still in it. The bloom is twelve
more small passes.

- Up to a display rate of 120 Hz nothing changes: every frame draws them.
- Above it the scene is still drawn on every frame, and the upsample still weighs the air by this
  frame's depth, so a frond's edge stays clean against the mist behind it. The mist's light itself is
  at most 8 ms old.
- When the lens moves faster than half a pixel a frame they are drawn on every frame, as before: a
  hard drop's jolt of the lens, and the pointer's parallax while the pointer moves. The slow sway and
  the breath of the lens are far under that.
- The bloom's boost and a flash are applied in the output pass, so they follow every frame as
  before. **The beams' strength (`uShafts`, which the heat of play and a moon's call raise) is read
  inside the march**, as the moonlight itself is, so above 120 Hz a change of it shows up to 8 ms
  late. It is eased, never a step.

A capture of the branch at a fixed moment is the same as main's (a maximum difference of 0 of 255 at
rest, in a four-line clear, a tenth of a second into a hard drop, on Minimal and in a portrait frame;
1 of 255 on the WebGL2 backend).

In the playground the mean frame falls from 2.74 to 1.74 ms at rest and from 3.04 to 1.98 ms under a
script of play.

## Not done

- **The march itself is as it was** when it is drawn: 0.81 ms in the playground, most of the frame's
  post chain. Each of its 24 steps reads the glazing's moonlight and the canopy's shade and loops over
  the lanterns and the open blooms. A cheaper march would be a change of look and is not needed for
  the bar.
- **FXAA follows 4× multisampling on High** (0.15 ms, a full-size pass). The fleet record's audit lists
  it; whether the cut-out leaves still need it is a question of look, left alone here.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-mg-ab1-*` (three rounds),
`opt-mg-vsyncA` and `-B` (240 Hz, with shots), `opt-mg-tiersA-*` and `-tiersB-*`, `opt-mg-before-passes` and
`-passes-storm` (main), `opt-mg-after-passes` and `-passes-storm`; `builds\mg-w1` (the branch),
`builds\main-59bd3d4da`; `opt\moonlit-greenhouse\pg\probe-p1.txt` (the playground probe),
`opt\moonlit-greenhouse\shots\` (captures and difference maps: `main-*.png`, `new-*.png`, `diff-*.png`) and
`opt\moonlit-greenhouse\patch\` (`p1`, `p2`: the change). The game's shots at the same moments are in
`bench-out\perf-lidopen-high-vsync\shots\` (`moonlit-greenhouse.rest.opt-before.jpg` and `.opt-after.jpg`,
and the same for `storm`).
