# Grainfields at 400 fps on High (2026-12-09)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Grainfields reaches the bar.** Its worst window goes from 272-275 to 409-416 fps. High keeps its
4× multisampling and every pixel of the barley; the one change of look is in the far shelterbelts'
needles, and at the game's size it does not show.

Branch `perf/fleet-400-grainfields`. Measured on the record's machine in Performance mode, on AC, lid
open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5), against main `dac229cac`.

## Result

Interleaved A/B, three rounds (`opt-gf8-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 |
|---|---:|---:|---:|
| main, round 1 | 299 | 274 | 272 |
| main, round 2 | 303 | 275 | 278 |
| main, round 3 | 301 | 275 | 278 |
| branch, round 1 | 428 | 411 | 409 |
| branch, round 2 | 434 | 415 | 414 |
| branch, round 3 | 436 | 419 | 416 |

At the panel's 240 Hz, late frames in rest / storm 1 / storm 2: main 0.00 / 0.42 / 0.00 %
(`opt-gf3-vsyncA`), branch 0.00 / 0.26 / 0.00 % (`opt-gf8-vsyncB`). Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, one run after the other (`opt-gf8-tiersA`, `opt-gf8-tiersB`):

| | main | branch |
|---|---:|---:|
| Minimal | 1281 / 1186 / 1068 | 1275 / 1188 / 1077 |
| Low | 1053 / 977 / 905 | 1072 / 1016 / 928 |
| Medium | 622 / 552 / 538 | 922 / 844 / 774 |
| High | 300 / 272 / 277 | 448 / 430 / 426 |
| Ultra | 207 / 188 / 197 | 322 / 306 / 308 |
| Extreme | 175 / 163 / 165 | 262 / 251 / 250 |

Minimal and Low run near a thousand frames a second, where the CPU sets the pace and one cell
differs from the next by several per cent.

GPU time per pass, in the game near 60 fps, where every pass is drawn on every frame
(`opt-gf3-before`, `opt-gf8-after`), ms:

| | main, rest | branch, rest | main, storm | branch, storm |
|---|---:|---:|---:|---:|
| the scene, 4× multisampled | 1.97 | 1.70 | 2.34 | 1.87 |
| the cloud deck's march | 0.30 | 0.28 | 0.53 | 0.38 |
| the light in the air | 0.32 | 0.31 | 0.18 | 0.18 |
| the bloom chain | 0.11 | 0.10 | 0.10 | 0.10 |
| the output pass | 0.10 | 0.09 | 0.10 | 0.09 |
| all | 2.79 | 2.49 | 3.23 | 2.62 |

Above 60 fps the branch no longer draws the march, the light in the air and the bloom on every
frame (below), so at 400 fps a frame carries a seventh of the march and under a third of the other two.

## What changed

Five things, in the order they were found. Only the fourth changes a pixel.

1. **The barley's pixels do the same lighting with less work** (the first step, 2026-12-08). A
   ribbon's normal is a blend of two directions that are fixed for each row of a plant, so the
   vertex stage hands over what those two make against the sun and the sky (four numbers), and a
   pixel blends them, where before it rebuilt and normalised the vectors. Under multisampling the
   stems and the ears are separate draws, and each carries only its own part's code.
2. **The soft light at its own pace** (`shared/paced-passes.js`). The bloom's passes and the light
   in the air are drawn at most 120 times a second, the cloud deck's march 60 times (`MARCH_HZ`:
   the deck is kilometres off and drifts a small part of a pixel a frame). A lens that turns half
   a pixel is served at once; the theme's own slow breath is a hundredth of a pixel between two
   marches. Up to a 60 Hz display nothing changes at all; at 120 Hz the march falls on every other
   frame. This is the largest gain: 0.8 to 0.9 ms of a 3.3 to 3.6 ms frame, well over the 0.5 ms
   the passes' GPU time alone says, because the CPU sets every pass up.
3. **The shelterbelts nearest first.** Each draw's trees, tufts and far cards are in order of
   distance, so the depth test turns the ones behind away.
4. **The far shelterbelts' sprays from fewer, wider needles** (`coarseSpray()`, `SPRAY_FAR`). A
   larch tuft is 84 to 96 triangles and its needles are under a pixel wide beyond about 60 m; two
   thirds of the tufts stand beyond 240 m. From there on a tuft is drawn from every third needle,
   three times as wide and no longer (a broad leaf grows by the same area about its middle; twigs
   that carry no leaf at that size are left out), in a draw of its own. A crown covers what it
   covered with a third of the triangles. Only where the scene is multisampled (High and up):
   Minimal, Low and Medium draw the sprays as main does. There a needle that thin is seldom a
   pixel at all and the frame is bound by its draws, and with the far sprays' own draws Minimal
   and Low measured 5 to 11 % under main (`opt-gf7-tiersB` against `opt-gf7-tiersA`).
5. **The locks' gaps: one circle round them all** (`gapBounds`, `GAP_REACH`). Every reader of the
   deck's cover looped over the live gaps the locks tear in the deck (twelve in a storm of play):
   each pixel of the sky, each step of the deck's march, each pixel of the land. The gaps stand
   together over the field, so the reactions write the circle round all of them, 3.5 radii clear
   of each (a gap is four millionths of its depth there), and a point outside it skips the loop.
   This was most of the storm's own cost: in the storm windows the march falls from 0.53 to
   0.38 ms and the scene by a tenth of a millisecond.

## What changed in the look

Playground captures against main at the same moments (1964 × 1227, `t=20`), mean difference of 255
and the share of pixels more than 8 levels apart:

| | mean | over 8 levels |
|---|---:|---:|
| at rest | 0.23 | 0.18 % |
| the storm break (`hour=0`) | 0.15 | 0.12 % |
| a quad (`event=quad`) | 0.25 | 0.08 % |
| fourteen locks, on the WebGL2 backend | 0.25 | 0.11 % |
| Minimal (the barley alone: no far sprays there) | 0.15 | 0.03 % |
| portrait, 390 × 844, ten locks | 0.68 | 0.95 % |

Two things make up all of it. The barley's rows differ by a fraction of a level, as the first step
left them (a portrait frame is nearly all barley, and small, so its share is the largest). And the
far shelterbelts: in the band of the frame they stand in, 3 % of the pixels differ by more than 8
levels. Side by side at four times the game's size a far crown is a little fuller and its needles
hold together where main's break into single samples
(`bench-runs\theme-fleet-2026-12\opt\grainfields\shots\c4-t-pair.png`); at the game's own size the
two read the same (`c4-pair-R.png`). The sky's rows are 0.0.

Step 5 was captured alone, before and after, in a moment with fourteen locks' gaps open: nothing
differs beyond the playground's own frame counter (`s6-after-locks.png`, `s7-after-locks.png` in
the same folder). The pace (step 2) changes nothing in a capture: at 30 frames a second every pass
is drawn on every frame.

The game's own shots at the same moments are in `bench-out\perf-lidopen-high-vsync\shots\`
(`grainfields.rest.opt-before.jpg`, `.opt-after.jpg`, and the same for `storm`).

## Where the time went

The first step found the frame's largest part and could not move it: the barley is two million
triangles of ribbons a pixel or two wide, and under 4× multisampling it is 1.1 ms of a 1.8 ms scene
pass. That step ended with the multisampling as the owner's call. The second day found the frame
elsewhere, and the multisampling stays as it is:

- The three soft passes cost 0.7 ms of GPU time and as much again on the CPU, on every frame, for
  light that moves a fraction of a pixel between frames.
- With parts left out one at a time under `pace=0`: the shelterbelts' foliage was 0.46 ms of the
  scene (1.7 million triangles, each smaller than a pixel beyond 60 m); their bark, 1.7 million
  triangles more, measured nothing, and neither did the herd, the geese, the far land or any effect.
- The storm windows ran 0.2 to 0.3 ms a frame slower than rest, and no playground state showed
  why until one with locks did (`event=lock&locks=14`): the loop over the locks' gaps, at every
  pixel that asks the deck anything.

## Not taken

- **No multisampling on High**, the first step's question: not needed, and both single-sampled
  pictures of the barley were poorer (`barley-no-smoothing.png`, `barley-fxaa.png` beside
  `barley-multisampled-main.png`).
- **Fewer pixels** (the march's size, High's pixel ratio): not needed.
- **A tree's sunlight worked out once a tree, in the vertex stage** (the deck's shadow on a tree is
  one value for the whole tree, and every pixel of bark and foliage works it out). Built and
  measured (`gf-w6`, `opt-gf6-*`): no pixel changed, and on High it gave 0.06 ms in a frame full of
  locks before the gap circle and nothing measurable after it; Minimal, Low and Medium ran 3 to 7 %
  slower at rest with it (without multisampling a far needle has more vertices than pixels). Taken out.
- **The bloom and the light in the air at 60 a second** as well: an estimated 0.03 ms each, and
  the bloom would trail a bright thing that moves by up to four frames of a 240 Hz display.
- **A second, coarser ring of sprays** beyond 480 m, or the first ring from 160 m: an estimated
  0.03 ms each, and nearer than 240 m a needle is wide enough to tell.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-gf8-ab1-*` (the A/B),
`opt-gf3-vsyncA` and `opt-gf8-vsyncB` (240 Hz, with shots), `opt-gf8-tiersA-*` and
`opt-gf8-tiersB-*`, `opt-gf3-before-passes*` and `opt-gf8-after-passes*`; the steps on the way:
`opt-gf3-ab1` (steps 1 to 3: worst window 365-376), `opt-gf4-ab1` (with step 4 and the march at 60:
396-399), `opt-gf6-ab1` (with step 5 and the tree's sunlight in the vertex stage: 419-420),
`opt-gf7-ab1` and `opt-gf7-tiers*` (without it, the far sprays still on every tier: 413-419).
`builds\gf-w8` is the branch as measured, `builds\main-dac229cac` main.
`opt\grainfields\pg\` holds the playground probes (`probe-p2` the pace, `probe-p4-parts` and
`probe-p5-trees` the parts, `probe-p7-*` and `probe-p8-bounds` the locks), `opt\grainfields\shots\`
the captures and difference maps, `opt\grainfields\patch\` each step as a patch script. The first
step's own data: `opt-gf-ab1-*`, `opt-gf-vsync1-*`, `opt-gf-aa0-*`, `builds\gf-w1`.
