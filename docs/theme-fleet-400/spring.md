# Spring at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Spring is faster on every tier from Medium up and does not reach the bar.** The worst window
goes from 320-324 to 347-349 fps, and rest from 345-354 to 377-378, with nothing to see of it in
the picture. The rest of the way is about 0.4 ms of GPU time a frame, and what is left of that
size is a change of look: the owner's call (below).

Branch `perf/fleet-400-spring`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-sp-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 354 | 339 | 324 |
| main, round 2 | 345 | 331 | 320 |
| main, round 3 | 348 | 333 | 321 |
| **branch**, round 1 | **378** | **365** | **349** |
| **branch**, round 2 | **378** | **365** | **347** |
| **branch**, round 3 | **377** | **366** | **348** |

No run throttled. (In the branch's third round the log names a browser on the machine using CPU
for part of the cell; its numbers are the other two rounds'.) Main is slower here than in the
fleet record (380 at rest, 351 in the worst window): the theme's light follows the clock, and
these runs were at midday.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.31 / 0.05 %, branch 0.00 / 0.00 / 0.31 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-sp-tiersA`,
`-tiersB`). In order. Minimal and Low have none of what changed and measure the same:

| | main | branch |
|---|---:|---:|
| Minimal | 1155 / 1158 / 1153 | 1160 / 1164 / 1158 |
| Low | 1059 / 1061 / 1034 | 1050 / 1055 / 1056 |
| Medium | 584 / 576 / 552 | 690 / 674 / 644 |
| High | 349 / 333 / 321 | 383 / 369 / 350 |
| Ultra | 257 / 248 / 233 | 271 / 260 / 245 |
| Extreme | 199 / 191 / 178 | 211 / 202 / 190 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the paced passes are still drawn on every frame):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 2.19 | 2.09 | 2.45 | 2.34 |
| the bloom's twelve passes, each time they run | 0.10 | 0.11 | 0.09 | 0.09 |
| the shafts' light map (half size; one frame in seven of this storm) | - | - | 0.01 | 0.01 |
| the canvas | 0.08 | 0.08 | 0.11 | 0.10 |
| **all** | **2.37** | **2.27** | **2.66** | **2.54** |

In the playground the mean frame falls from 3.01 to 2.64 ms at rest and from 3.05 to 2.72 ms under
a script of play.

## What changed

**1. The bloom and the shafts' light map are drawn at their own pace**: at most 120 times a
second, and at once when the lens has moved half a pixel (`src/themes/shared/paced-passes.js`, the
same file as on the other branches of this pass; `spring-post.js`). Up to a display rate of 120 Hz
nothing changes. Above it the scene is still drawn on every frame and the soft light over it is at
most 8 ms old. The bloom's boost, the flash and the shafts' march are in the output pass and follow
every frame as before.

This is most of the gain, and more on Medium than on High: on Medium the frame is short enough
that the thirteen passes' cost on the CPU counts, on High the frame waits for the GPU and only
their GPU time is saved.

**2. Nine of the river's twenty-six noise reads are filtered plainly** (`spring-river.js`,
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

**3. The meadow's plants work out the air at their vertices** (`spring-meadow.js`,
`spring-light.js` `aerialAt`). The haze and the mist between the eye and a blade of grass or a petal
are the same all over it; they were worked out again at every pixel (two exponentials and the sun's
glow). They are now two varyings, and a pixel only applies them.

## What changed in the look

Nothing to see. A capture of the branch at a fixed moment differs from main's by a mean of 0.05 of
255 and by more than 8 levels in 0.07 % of its pixels, all of them on the water, from the nine
reads: at rest, on the WebGL2 backend, on Minimal, in a portrait frame, in a line clear, a
four-line clear and a perfect clear (most in any pixel: 35 to 39; 84 on a few of a perfect clear's
sparks). At three times the size, where it differs most, I could not tell the two apart
(`opt\spring\shots\pair-river-worst-3x.png`, main left). The meadow's change alone is 1 of 255 at
most.

## Why it is not at the bar

On High the frame waits for the GPU. The worst window is 2.87 ms a frame on the branch; the bar
is 2.5. What the scene costs, measured in the playground at rest (of 2.2 ms):

| | ms |
|---|---:|
| the river's shading (a flat colour in its place) | 0.47 |
| the meadow: the grass 0.25, the flowers 0.23, each half shading and half geometry | 0.48 |
| 4× multisampling (the scene without it) | 0.50 |
| the trees | 0.17 |
| the ground's shading | 0.09 |
| the mist, the motes and the birds at rest (more in a storm) | 0.08 |

No one part holds the gap. A storm adds 0.25 ms to the scene in the game: the flood swells the
fall's mist, which is blended over the 4× target.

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
  them.
- **The whole river at a 4× filter**: 0.20 ms, the far water a touch softer
  (`pair-river-4x-filter-2x.png`). **At 2×**: 0.28 ms, the foam's lace visibly softer.

## The owner's calls

Each of these is a change of look, and none is taken:

- **The river's churn, ripples and lines at a 4× filter**: about 0.1 ms more. Not enough alone.
- **Multisampling on High**: 0.5 ms of the scene. The meadow's blades and the tree lines are what it
  is for.
- **The fall's mist at half size**, drawn apart and laid over the scene: it would take most of a
  storm's 0.25 ms. A larger change, not tried.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-sp-ab1-*` (three rounds),
`opt-sp-vsyncA` and `-B` (240 Hz, with shots), `opt-sp-tiersA-*` and `-tiersB-*`,
`opt-sp-before-passes` and `-passes-storm` (main), `opt-sp-after-passes` and `-passes-storm`;
`builds\sp-w1` (the branch), `builds\main-59bd3d4da`; `opt\spring\pg\probe-*.txt` (the playground
probes: `1`, `2` the parts, `3`, `4` the ground's order, `6`, `7` the meadow and flat colours, `8`,
`9` the river's rows, `11` to `15` the filter, `16` the branch against main), `opt\spring\shots\`
(captures and difference maps, and the pairs named above) and `opt\spring\patch\` (`p2`, `p3`, `p4`:
the change; `p1`: the ground in two parts, dropped). The game's shots at the same moments are in
`bench-out\perf-lidopen-high-vsync\shots\` (`spring.rest.opt-before.jpg` and `.opt-after.jpg`, and
the same for `storm`).
