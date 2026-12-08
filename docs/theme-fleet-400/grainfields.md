# Grainfields toward 400 fps on High (2026-12-08): a first step, not done

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Grainfields does not reach the bar on this branch.** Its worst window goes from 259-261 to 269-273
fps with no visible change. Getting to 400 needs a decision about the scene's 4× multisampling, which
changes how the barley looks; that is the owner's call and is laid out below.

Branch `perf/fleet-400-grainfields`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, two rounds (`opt-gf-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 |
|---|---:|---:|---:|
| main, round 1 | 286 | 264 | 261 |
| main, round 2 | 284 | 261 | 259 |
| branch, round 1 | 303 | 277 | 273 |
| branch, round 2 | 297 | 269 | 272 |

At the panel's 240 Hz, late frames in rest / storm 1 / storm 2: main 0.00 / 0.32 / 0.16 %, branch
0.28 / 0.26 / 0.00 %. Both under 0.5 %.

## What changed (no visible change)

The barley's pixels do the same lighting with less work. A ribbon's normal is a blend of two
directions that are fixed for each row of a plant, so the vertex stage now hands over what those two
make against the sun and the sky (four numbers), and a pixel blends them, where before it rebuilt
and normalised the vectors. Under multisampling the stems and the ears are separate draws, and each
now carries only its own part's code.

Playground captures against main (same frame, 1707 × 1067): a mean difference of 0.08 to 0.21 of 255
across the storm break, the golden hour, the dawn mist and a four-line clear; no more than 0.16 % of
the pixels differ by more than 8 levels. Side by side at 2× they read the same
(`bench-runs\theme-fleet-2026-12\opt\grainfields\shots\pair-rest-near-main-vs-branch.png`). The WebGL2
backend, Minimal and a portrait frame match main the same way. The game's own shots at the same
moments are in `bench-out\perf-lidopen-high-vsync\shots\` (`grainfields.rest.opt-before.jpg`,
`.opt-after.jpg`, and the same for `storm`).

## Where the time goes

GPU time on main at rest, in the game: 3.26 ms a frame. The scene pass, at 4× multisampling, is 2.43;
the light in the air 0.32; the cloud deck's march 0.30 (0.52 in a storm); the output pass 0.10; the
bloom chain 0.11.

In the playground at the game's size:

| | scene pass, ms |
|---|---:|
| as shipped (4× multisampling) | 2.21 |
| without multisampling | 1.28 |
| without the barley | 0.89 |
| without the shelterbelts | 1.71 |
| the barley alone, 4× | 1.50 |
| the barley alone, no multisampling | 0.82 |

The barley is about two million triangles of ribbons a pixel or two wide. Under 4× multisampling a
ribbon's pixels are shaded about 2.5 times as often as without it (0.77 ms of shading against 0.30),
because every pixel a thin triangle only partly covers is shaded, and a ribbon's two triangles meet
along its whole length. With the barley's shading removed altogether the multisampled scene still
costs more than a 400 fps frame allows. So this theme cannot reach 400 on High while its scene is
multisampled at today's barley density.

## The owner's call: multisampling on High

Measured in the game with the Anti-aliasing switch off, which draws High with no multisampling and
no other smoothing (`opt-gf-aa0`, one round): main 407 fps at rest and 350 / 332 in the storms; this
branch 417 and 360 / 341.

What the barley looks like each way, the same frame at 2×, in
`bench-runs\theme-fleet-2026-12\opt\grainfields\shots\`:

- `barley-multisampled-main.png`: today. Fine stems, small ears, deep gaps between them.
- `barley-no-smoothing.png`: no multisampling. Brighter and flatter; the awns alias into stripes.
- `barley-fxaa.png`: no multisampling, FXAA instead (what Medium draws). Smooth, but the ears run
  together into soft blobs and the fine stems go.

Neither single-sampled picture is as good as today's. Moving High off multisampling would need the
single-sampled barley redrawn so it keeps the fine look (thinner ears, the awns' haze, stems that
hold together at a pixel wide), and that is a piece of design work to judge by eye, not a switch.

Even then the storms would sit near 340, so about another 0.5 ms has to come out of the storm
itself: the cloud deck's march grows from 0.30 to 0.52 ms as the storm breaks, and the record (§11c)
names a texture painted on the CPU and two pipelines built at the first effect.

Smaller levers, measured or estimated, none taken here because they do not reach the bar alone:
the light in the air and the cloud deck marched at 0.42 of the frame, not 0.50 (about 0.17 ms
together); High's pixel ratio at 1.10, not 1.15 (about 0.2 ms).

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-gf-ab1-*` (the A/B),
`opt-gf-vsync1-A` and `-B` (240 Hz, with shots), `opt-gf-aa0-*` (Anti-aliasing off),
`opt-gf-before-passes`, `-passes-storm`, `-census`, `-census-storm` (main's profile);
`builds\gf-w1` (the branch as measured); `opt\grainfields\pg\` (playground captures and difference maps).
