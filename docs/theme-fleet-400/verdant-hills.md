# Verdant Hills at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Verdant Hills clears the bar with no change to its look**: the worst window goes from 284-292 to
427-435 fps, and rest from 306-311 to 465-478.

Branch `perf/fleet-400-verdant-hills`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

The branch's first commit reached the bar by drawing High at 1.15 times the window's pixels instead of
1.25, a change of look. Its second commit paces the soft light (below) and puts High back at 1.25: the
pixel ratio is main's again, and the bar holds with room.

## Result

Interleaved A/B, three rounds (`opt-vh-ab3`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 311 | 305 | 292 |
| main, round 2 | 307 | 302 | 291 |
| main, round 3 | 306 | 300 | 284 |
| **branch**, round 1 | **478** | **459** | **435** |
| **branch**, round 2 | **466** | **450** | **428** |
| **branch**, round 3 | **465** | **447** | **427** |

The two earlier builds of the branch, measured the same day against a main at 288-293 in the worst
window (`opt-vh-ab1`, `-ab1b`, `-ab2`): the first two changes alone, at 1.25, gave 412-424 at rest and
401-404 / 384-391 in the storms; with High at 1.15 they gave 444-448 and 426-434 / 411-414. No run
throttled.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.00 / 0.47 %, branch 0.00 / 0.00 / 0.26 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-vh-tiersA`, `-tiersB3`).
In order, and each one faster than main's:

| | main | branch |
|---|---:|---:|
| Minimal | 1812 / 1424 / 1134 | 1889 / 1469 / 1154 |
| Low | 1013 / 913 / 823 | 1247 / 1061 / 846 |
| Medium | 567 / 504 / 515 | 949 / 754 / 587 |
| High | 304 / 298 / 286 | 463 / 445 / 424 |
| Ultra | 242 / 238 / 229 | 372 / 356 / 337 |
| Extreme | 182 / 178 / 173 | 281 / 269 / 255 |

GPU time per pass, milliseconds a frame (timestamp queries in the game, taken on the branch's first
commit, at 1.15):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 2.04 | 1.61 | 2.15 | 1.65 |
| the cumulus march (half size), each time it runs | 0.44 | 0.37 | 0.42 | 0.38 |
| the light between the clouds (half size) | 0.09 | 0.07 | 0.10 | 0.08 |
| the output pass and the bloom chain | 0.15 | 0.14 | 0.16 | 0.14 |
| **all** | **2.72** | **2.19** | **2.82** | **2.24** |

The profile runs at about 60 frames a second, where the clouds, the light between them and the bloom
are still drawn on every frame, so each line is the price of one draw and the total is a frame at that
pace. Uncapped, at 440 frames a second, one frame in six marches the clouds: 0.08 ms a frame in the
playground, from 0.48.

## What changed without changing the picture

Three things. The first two take rest from 305-312 to 412-424 fps; the third, to 465-478.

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

3. **The light between the clouds and the bloom are drawn at their own pace**: at most 120 times a
   second, and at once when the lens has moved half a pixel (`src/themes/shared/paced-passes.js`, the
   same file as on Summer's, Sunbraid's and Moonlit Greenhouse's branches). Both are wide, soft light:
   the shafts are marched through clouds that drift a hair a frame, and the bloom is twelve small
   passes. They are little GPU time (0.2 ms together) but thirteen passes to set up on every frame,
   and at the same pixel ratio the worst storm gains more than their GPU time alone: 384-391 to
   427-435 fps. Up to a display rate of 120 Hz nothing changes: every frame draws them. Above it the scene is still drawn on every frame, and the soft
   light over it is at most 8 ms old. A capture at a fixed moment is the same as the first commit's
   (a maximum difference of 1 of 255 on WebGPU, 0 on WebGL2).

## What changed in the look

Nothing. The first commit drew High at 1.15 times the window's pixels, not 1.25; with the paced
passes the worst storm holds 427-435 at 1.25, so `PIXEL_RATIO_CAP` in
`src/themes/verdant-hills/verdant-hills-theme.js` is main's again. (The pairs that showed the step,
`pair-rest-*.png` in the folder named below, are kept for reference: at 1.15 the daisies' petals and
the far oaks were a touch softer when enlarged twice.)

Before and after from the game at the same moments, in
`bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\`:
`verdant-hills.rest.opt-before.jpg` and `.opt-after.jpg`, `verdant-hills.storm.opt-before.jpg` and
`.opt-after.jpg` (the after shots are the final build's); and in
`bench-runs\theme-fleet-2026-12\opt\verdant-hills\shots\`.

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

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-vh-ab3-*` (the final branch,
three rounds), `opt-vh-ab1-*`, `opt-vh-ab1b-*` (the first two changes at 1.25) and `opt-vh-ab2-*` (the first
commit, at 1.15), `opt-vh-vsyncA` (main at 240 Hz) and `-vsyncB3` (the final branch), `opt-vh-tiersA-*` and
`-tiersB3-*`, `opt-vh-after-passes` and `-passes-storm`, `opt-vh-before-passes`, `-passes-storm`,
`-census` and `-census-storm` (main); `builds\vh-w1` (the first two changes at 1.25), `builds\vh-w2` (the first
commit), `builds\vh-w3` (the final branch), `builds\main-59bd3d4da`; `opt\verdant-hills\pg\` (playground probes `probe-*.txt`, captures and
difference maps) and `opt\verdant-hills\patch\` (the experiments, `e*.mjs`; `p7.mjs` is the paced passes).
