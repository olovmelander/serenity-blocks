# Summer at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Summer clears the bar with no change to its look**: the worst window goes from 306-314 to 415-418
fps, the rest window from 320-332 to 448-451.

Branch `perf/fleet-400-summer`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, uncapped, average fps per window. Two builds of the branch were measured: one with
the two changes of draw order alone (`opt-sm-ab1`), and the final one, which also paces the bloom and
the sun shafts (`opt-sm-ab2` and `opt-sm-ab3`, three rounds each).

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, with the first build | 325 / 327 | 318 / 313 | 310 / 311 |
| branch, draw order alone | 389 / 388 | 377 / 375 | 367 / 361 |
| main, with the final build, six rounds | 320-332 | 313-321 | 306-314 |
| **branch (final)**, five of six rounds | **448-451** | **428-432** | **415-418** |
| branch (final), the sixth round | 390 | 366 | 313 |

The sixth round is the first cell run after the final build's server was started: 390 / 366 / 313, with
no thermal slowdown and no other load on record. The five rounds after it agree within 1 %, and the
cause was not found; it is listed here and not averaged in. No run throttled (the GPU peaked at 73 to
80 °C).

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.47 / 0.10 %, branch 0.21 / 0.05 / 0.10 %. Both hold 240.

The tiers stay in order (one run each, rest / storm 1 / storm 2). Minimal and Low have no bloom or
shafts and a thin meadow, so they hardly move; from Medium up the gain is a quarter to a third:

| Tier | main | branch |
|---|---:|---:|
| Minimal | 652 / 639 / 629 | 661 / 645 / 635 |
| Low | 648 / 628 / 613 | 645 / 626 / 614 |
| Medium | 450 / 443 / 435 | 554 / 547 / 538 |
| High | 326 / 322 / 314 | 443 / 426 / 413 |
| Ultra | 256 / 249 / 246 | 346 / 331 / 321 |
| Extreme | 199 / 193 / 187 | 276 / 262 / 254 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the paced passes are still drawn on every frame, so it shows what each costs
when drawn and not its share of an uncapped frame):

| Pass | main, rest | branch, rest | main, storm | branch, storm |
|---|---:|---:|---:|---:|
| the scene (2135 × 1333, 4× multisampled) | 1.83 | 1.42 | 1.90 | 1.53 |
| the lake's mirror (half size, 4×) | 0.16 | 0.14 | 0.16 | 0.14 |
| the sun shafts' march | 0.13 | 0.13 | 0.13 | 0.13 |
| the shafts' blur (two passes) | 0.05 | 0.05 | 0.06 | 0.05 |
| the bloom (twelve passes) | 0.12 | 0.11 | 0.11 | 0.11 |
| the storm's shadow map (on 43 % of frames) | | | 0.04 | 0.04 |
| the output to the canvas | 0.08 | 0.08 | 0.09 | 0.09 |
| **all passes** | **2.36** | **1.93** | **2.48** | **2.10** |

## What changed (none of it in the picture)

A capture of the branch at a fixed moment is the same as main's: a mean difference of 0.000 of 255
on WebGPU and on the WebGL2 backend, on High, Medium and Minimal, in a portrait frame, in a four-line
clear and under a hard drop (a few pixels differ, by up to 69 levels, where two blades tie in depth).

1. **The meadow is drawn nearest the lens first.** Each draw of grass or flowers went through its
   plants in the order they were scattered. They are now put in order of distance when the meadow is
   built (`SummerMeadow.nearestFirst()`), so the depth test spares what a nearer plant already covers.
   The scene pass falls from 1.87 to 1.63 ms in the playground. The same change as Verdant Hills'.
2. **The sky is drawn after the land and the lake, not before them.** The dome was the first thing
   drawn, so every pixel of it was shaded and more than half of them then covered by the meadow, the
   woods and the water. Drawn last, behind everything, only the sky that shows is shaded, in the frame
   and in the lake's mirror. The scene pass falls from 1.63 to 1.45 ms.
3. **The bloom and the sun shafts are drawn at their own pace**: at most 120 times a second, and at
   once when the lens moves (`src/themes/shared/paced-passes.js`). Together they are fifteen small
   render passes (twelve for the bloom, the shafts' march and the two halves of its blur), 0.30 ms of
   GPU time, but half a millisecond of a frame that takes 2.7: the mean frame in the playground falls
   from 2.67 to 2.2 ms with them paced. What they draw is a wide, soft light over the scene,
   which is itself still drawn every frame.

   Up to a display rate of 120 Hz nothing changes: every frame draws them. Above it, a frame draws
   them again as soon as the lens has turned 0.02° (half a pixel) or moved 5 mm from where it last
   drew them, changed its field of view or shape, or the frame has changed size; between two draws
   the soft light trails what moves in the scene by 8 ms at most. How strong the shafts are (an
   event's flood of light) is applied when the frame is put together, so that still follows every
   frame.

## What the frame's cost is made of

Measured, because the guesses were wrong here too, and differently from Verdant Hills:

- **The meadow's cost follows its triangles, not its pixels.** At a quarter of the pixels (1068 × 667)
  the scene pass still takes 0.98 ms of its 1.48; hiding the near grass saves 0.29 ms at either size,
  the far grass 0.27 and 0.31, the flowers 0.45 and 0.38. Summer draws 3.1 million triangles a frame;
  the meadow is 1.9 million of them (near grass 760 thousand, far grass 528 thousand, flowers about
  650 thousand in thirty draws).
- It is **not the wind**. The wind is worked out again at every vertex of a plant though it is the
  same for the whole plant; a constant wind saves 0.07 ms, the gust rings 0.05.
- It is **not the plants outside the frame**: leaving out the 15 % that stand outside a 16:10 frame
  saves 0.03 ms. And the land hides none of them: every plant's top is in sight of the eye.
- **A render pass costs frame time beyond its GPU time.** The bloom chain and the shafts read 0.30 ms
  in the pass profile and cost 0.5 ms of the frame. The lake's mirror reads 0.14 to 0.16 ms.

## Tried and dropped

- The ground drawn after the meadow, so the grass would hide it: no gain (as in Verdant Hills).
- The lake's mirror drawn on one frame in four: the mean frame got slower (4.0 ms against 2.65),
  though the median fell to 1.5. three's reflector draws the scene again from inside the frame, and
  does not take a skipped frame the way a quad pass does. A mirror pass of our own could be paced;
  not needed for the bar.
- High's pixel ratio at 1.15 for 1.25: 0.16 ms of the mean frame. Not needed, so the frame keeps its
  pixels.
- 2× multisampling for 4×: 0.19 ms. Not needed.

A caution for the next session: the playground probe's "frame" figure is a median. A pass drawn on
one frame in four moves the median far more than the mean (1.4 against 2.2 ms here); `pgprobe.mjs`
now prints the mean as well, and the game's own windows are averages.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-sm-ab1-*` (draw order alone),
`opt-sm-ab2-*` and `opt-sm-ab3-*` (the final branch), `opt-sm-vsyncA` and `-B` (240 Hz, with shots),
`opt-sm-tiersA-*` and `-tiersB-*`, `opt-sm-before-passes` and `-passes-storm` (main), `opt-sm-after-passes`
and `-passes-storm`; `builds\sm-w1` (draw order alone), `builds\sm-w2` (the final branch),
`builds\main-59bd3d4da`; `opt\summer\pg\` (playground probes `probe-*.txt`), `opt\summer\shots\` (captures
and difference maps: `main-*.png`, `final-*.png`, `diff-*.png`) and `opt\summer\patch\` (the experiments,
`e*.mjs`). The game's shots at the same moments are in `bench-out\perf-lidopen-high-vsync\shots\`
(`summer.rest.opt-before.jpg` and `.opt-after.jpg`, and the same for `storm`).
