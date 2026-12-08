# Fluid Dreams at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

Branch `perf/fleet-400-fluid-dreams`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-fd-ab1`, two rounds, and `opt-fd-ab2`, one), uncapped, average fps
per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 638 | 371 | 273 |
| main, round 2 | 631 | 370 | 295 |
| main, round 3 | 626 | 371 | 290 |
| branch, round 1 | 886 | 566 | 451 |
| branch, round 2 | 900 | 563 | 474 |
| branch, round 3 | 889 | 561 | 454 |

No second of thermal slowdown in any cell; the GPU peaked at 75 to 77 °C.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 2.80 / 5.10 %, branch 0.00 / 0.26 / 0.05 %.

The tiers on the branch, rest / storm 1 / storm 2: Minimal 3783 / 2829 / 2507, Low 2412 / 1343 / 1000,
Medium 1166 / 779 / 675, High 888 / 555 / 466, Ultra 567 / 345 / 248, Extreme 479 / 292 / 212. Still in
order. The baseline's worst windows were Minimal 1618, Low 795, Medium 443, High 320, Ultra 179 and
Extreme 132: every tier gained, since every tier runs the same march with its own budget.

GPU time per pass, milliseconds a frame (timestamp queries in the game):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (the liquid is nearly all of it) | 0.91 | 0.54 | 3.19 | 1.74 |
| the output pass | 0.15 | 0.14 | 0.16 | 0.14 |
| FXAA and the bloom chain | 0.17 | 0.15 | 0.15 | 0.15 |
| **all** | **1.23** | **0.83** | **3.50** | **2.03** |

## What changed

The theme is one material that follows every view ray through one field of liquid: the sea, the drops,
the Great Drop and its thread. Nothing in its design, its colours or its events changed. What changed is
how a ray finds the surface, in two steps (`src/themes/fluid-dreams/fluid-dreams-liquid.js`).

1. **A ray marches only past liquid it can touch.** Each group of drops had one sphere round all of it,
   and a ray through that sphere marched the whole way across. The Great Drop's sphere holds the Drop,
   its thread and its crown, and most rays through it pass nothing. A ray now tests each drop of a group
   it crosses (its radius plus the reach of its pull on the sea, `GROUP_MARGIN`) and the thread's own
   upright bound, and marches only from the first to the last it passes. At rest 27 % of the frame's
   pixels march, where 48 % did.
2. **A stride looks ahead.** The old march stepped by the field's distance, which assumes every drop is
   coming straight at the ray. A ray that skimmed a drop, or left one after a bounce, crept along its
   outline and used the whole budget of steps; those rays were a small share of the pixels and most of
   the cost. A drop's distance along a straight ray can be bounded from one reading (it is never nearer
   than its tangent says), so each term of the field is bounded a stride ahead and the ray steps as far
   as the bounds prove clear. Where a stride does cross the surface, the crossing is found between the
   last point above and the first below. A marched pixel now takes 3.6 to 4.7 steps, where it took 8 to
   12.

Measured in the playground at the game's size (the scene pass, ms): at rest 0.87 → 0.51, two seconds
into a four-line clear 2.02 → 0.90, a twist 1.84 → 0.96, a combo of five 1.20 → 0.63.

## What changed in the look

The surface the new march finds is the same liquid, found more exactly. Against a reference march in
tiny steps (1500 of half the field's distance), the branch is nearer the true picture than main in every
state compared. Mean difference from the reference, of 255, main and then the branch: at rest 0.35 and
0.15, in a twist 0.98 and 0.33, one second into a four-line clear 1.03 and 0.25, two seconds into it
0.18 and 0.10. Nearly everywhere that shows only as an
outline moved by a pixel and ripples round the drops' feet lying a touch differently. Two places show
more, and both are faults of the old march that the new one does not make:

1. **The crater a second after a four-line clear.** On main the crater's glow is drawn as a flat white
   slab over the near sea, with a jagged end: the old march overshot the crater's near rim and landed on
   its lit floor. The branch draws what the reference draws: the rim hides most of the floor, and the
   glow is a slim bright crescent along it. The white accent is smaller than it was (the frame's mean
   brightness at that moment falls from 173.2 to 172.6 of 255). I judge it cleaner and at least as
   good. If the larger glow is missed, the crater's light can be made to spill over its rim on purpose,
   in the shading, at no measurable cost: the owner's call.
   `bench-runs\theme-fleet-2026-12\opt\fluid-dreams\shots\pair-crater.png` (main, branch, reference).
2. **A twist's funnel.** On main the funnel's lip is ringed with saw teeth; on the branch it is smooth,
   but for a few small notches beside the thread.
   `…\opt\fluid-dreams\shots\pair-funnel.png` (main, branch).

Before and after from the game at the same moments, in
`bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\`:
`fluid-dreams.rest.opt-before.jpg` and `.opt-after.jpg`, `fluid-dreams.storm.opt-before.jpg` and
`.opt-after.jpg`. The bench takes its storm shot a fixed time into the storm, not on a fixed event, so
those two show different pieces and different splashes; the pairs at one pinned instant are the
playground's, below. (Main's storm shot happens to show the saw teeth round the Drop's foot.)

Also captured on both builds, with a clean console and only the small differences above: the WebGL2
backend (at rest, a four-line clear), Minimal, Low and Ultra, a tall phone frame (390 × 844), the board's
layout, and twelve event states (lock, hard drop, two- and three-line clears, four-line clears at 1, 2
and 3 s, a twist, back-to-back, combo 8, a perfect clear, game over). Pairs and difference maps:
`…\opt\fluid-dreams\pg\v-*-A.png`, `-B.png`, `-diff.png`.

## Tried and dropped

- **The bounds alone** (step 1 without step 2): 40 % fewer marching pixels and hardly any time saved. The
  rays it spared were the cheap ones.
- **A longer stride onto the sea** under a drop's foot, with the crossing bracketed: no fewer steps. The
  crawl was along the drops' outlines, not onto the sea.
- **A smaller budget of steps**: fast, and it is how the cost was found (halving the budget saved far more
  than the share of pixels that used it), but it opens holes in the liquid's outlines.

Cost on this GPU followed the rays that used the whole budget, not the mean number of steps and not the
number of marching pixels.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-fd-ab1-*` and `opt-fd-ab2-*` (the A/B),
`opt-fd-vsyncA` and `opt-fd-vsyncB` (240 Hz, with shots), `opt-fd-tiersB-*`, `opt-fd-after-passes` and
`-passes-storm`, `opt-fd-before-passes`, `-passes-storm` and `-census-storm` (main); `builds\fd-w2` (the
branch as measured; `fd-w1`, the first two A/B rounds, has the same shader), `builds\main-59bd3d4da`;
`opt\fluid-dreams\pg\` (playground probes, captures and difference maps).
