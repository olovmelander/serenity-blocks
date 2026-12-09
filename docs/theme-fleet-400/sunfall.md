# Sunfall at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Sunfall clears the bar**: the worst window goes from 320-325 to 437-449 fps, and rest from
348-350 to 487-502. One change is for the owner to judge: the canopy's far crowns
are drawn from fewer triangles. Side by side at two and three times their size they read the same.

Branch `perf/fleet-400-sunfall`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-sf-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 348 | 337 | 320 |
| main, round 2 | 350 | 337 | 325 |
| main, round 3 | 349 | 339 | 321 |
| **branch**, round 1 | **502** | **471** | **449** |
| **branch**, round 2 | **487** | **457** | **437** |
| **branch**, round 3 | **490** | **461** | **439** |

No run throttled. The branch's second round timed out in the harness at its first try and was run
again; the harness has done that now and then on main's builds too (six logs of 72 so far).

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.00 / 0.42 %, branch 0.00 / 0.21 / 0.00 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-sf-tiersA`, `-tiersB`).
In order, and each one faster than main's:

| | main | branch |
|---|---:|---:|
| Minimal | 1265 / 1216 / 1159 | 1504 / 1474 / 1463 |
| Low | 895 / 859 / 815 | 1308 / 1224 / 1144 |
| Medium | 509 / 483 / 471 | 740 / 700 / 663 |
| High | 347 / 336 / 318 | 496 / 464 / 443 |
| Ultra | 277 / 267 / 256 | 360 / 339 / 326 |
| Extreme | 241 / 234 / 221 | 294 / 278 / 263 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the bloom is still drawn on every frame):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 2.08 | 1.26 | 2.21 | 1.22 |
| the light in the air (full size) | 0.54 | 0.55 | 0.70 | 0.71 |
| the bloom's twelve passes, each time they run | 0.10 | 0.12 | 0.13 | 0.11 |
| the canvas | 0.07 | 0.07 | 0.07 | 0.07 |
| **all** | **2.79** | **2.00** | **3.12** | **2.11** |

## What the cost was made of

The fleet record named six instanced sets of the jungle, about 1.1 ms together. Measured in the
playground at the game's size (1964 × 1227, 4× multisampling), the scene pass:

| | scene pass, ms |
|---|---:|
| as shipped | 1.67 |
| without the jungle | 0.39 |
| the crowns in one flat colour, with no leafy edge | 0.75 |
| without multisampling | 1.27 |
| the crowns drawn nearest the eye first | 1.69 |
| every crown from half its triangles | 1.26 |
| every crown from a quarter | 0.88 |
| every crown from an eighth | 0.73 |

The canopy is 5,924 crowns of 720 triangles each: 4.27 million triangles, seen from 150 to 830 m.
Six crowns in seven cover a patch of the frame under 46 pixels across, so their triangles are two or
three pixels each. A triangle that small is the dearest thing a multisampled frame can draw: its
pixels are shaded again along all three edges, and the crown's shading is long (two noise reads, the
sun's mask, the canopy's shadow, the column's light). The order the crowns are drawn in does not
matter (the canopy is one layer deep from above), and the triangles alone, shaded flat, are 0.36 ms.
So the cost follows the triangle count, and the count is what was cut.

## What changed

1. **A crown that is seen small is drawn from fewer of its own triangles**
   (`src/themes/sunfall/sunfall-crown-lod.js`). The crowns nearest the eye keep the authored mesh.
   A crown seen with a radius under 26 pixels (on High, on this display) is drawn from 360
   triangles, under 17 pixels from 180 and under 9 from 90, so a level's triangles stay about as
   large on screen as the authored crown's are at 26. On High that is 572 crowns at 720 triangles,
   1,134 at 360, 2,706 at 180 and 1,512 at 90: 1.44 million triangles, a third of main's. Ultra and
   Extreme draw a finer frame and keep more (the thresholds follow the tier's pixel ratio); the
   lower tiers keep fewer.

   A level is a shorter index list over the crown's own vertices: triangles are taken out by
   folding one vertex onto a neighbour, the fold that moves the surface least first, never one that
   turns a triangle over. The vertices that stay keep their place, their normal and their baked
   occlusion and height, so no asset was made or changed. The lists are worked out once a session
   (13 to 29 ms a crown in a test on a mesh of the same size, six crowns), in the build's own slices
   so the theme still playing keeps its frames.

   The same crowns stand in the same places with the same dice: a flush of New Growth and a perfect
   clear's colours fall on the same crowns as on main.

2. **The bloom is drawn at its own pace**: at most 120 times a second, and at once when the lens
   has moved half a pixel (`src/themes/shared/paced-passes.js`, the same file as on the other
   branches of this pass). Twelve small passes of wide, soft light. Up to a display rate of 120 Hz
   nothing changes; above it the scene and the light in the air are still drawn on every frame.

In the playground the scene pass falls from 1.67 to 1.0 ms and the mean frame from 2.96 to 2.07 ms.

## The look, for the owner to judge

The crowns' levels change pixels: a capture at a fixed moment differs from main's by a mean of 0.27
of 255, with 0.33 % of the pixels more than 8 levels apart (0.39 and 0.81 % in a perfect clear's
flush, 0.24 and 0.24 % on the WebGL2 backend, 0.36 and 0.64 % on Minimal, 0.13 and 0.12 % on
Extreme). The differences lie along the far crowns' edges and in the lit pool, where the sun picks
out each crown's shape; the nearest crowns are drawn exactly as before.

Main on the left, the branch on the right, in `bench-runs\theme-fleet-2026-12\opt\sunfall\shots\`:

- `pair-canopy-pool-2x.png`: the lit pool and the crowns round it, twice their size.
- `pair-canopy-far-3x.png`: the far canopy toward the passage, three times its size.
- `pair-perfect-2x.png`: a perfect clear's flush of colour over the crowns.
- `pair-minimal-2x.png`: the Minimal tier, which keeps the fewest triangles.

The lianas either side of the card were left out of these captures: their leaves fall differently
on every load, on main too, and would have hidden the crowns' differences in the numbers.

If the far crowns should keep more, the thresholds are three numbers (`CROWN_LOD.below`). With every
crown from half its triangles the scene pass was 1.26 ms, against 1.0 with the levels as they are.

## Tried and dropped

- The crowns drawn nearest the eye first: no gain (1.69 against 1.67 ms). From above the canopy is
  one layer deep, so there is little behind a crown to spare.

## Not done

- **The light in the air** is still integrated for every pixel on every frame (0.55 ms, the frame's
  second cost). It is composited with the scene at full size, so pacing it would let a moving leaf
  show the air of a frame ago round its edge.
- **The crown's shading** is as it was. With the triangles cut it is no longer the limit.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-sf-ab1-*` (three rounds),
`opt-sf-vsyncA` and `-B` (240 Hz, with shots), `opt-sf-tiersA-*` and `-tiersB-*`, `opt-sf-before-passes` and
`-passes-storm` (main), `opt-sf-after-passes` and `-passes-storm`; `builds\sf-w1` (the branch),
`builds\main-59bd3d4da`; `opt\sunfall\pg\probe-*.txt` (the playground probes), `opt\sunfall\shots\`
(captures `main-*.png` and `new-*.png`, difference maps `diff-*.png`, the pairs) and
`opt\sunfall\patch\` (`p2`, `p3`: the change; `e1`, `e2`: the experiments; `p1`: the order that did
not help). The game's shots at the same moments are in `bench-out\perf-lidopen-high-vsync\shots\`
(`sunfall.rest.opt-before.jpg` and `.opt-after.jpg`, and the same for `storm`).
