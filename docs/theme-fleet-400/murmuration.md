# Murmuration at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Murmuration clears the bar with no change to its look**: the worst window goes from 352-354 to
433-440 fps, and rest from 423-433 to 688-695.

Branch `perf/fleet-400-murmuration`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).
Murmuration's High draws 1.25 times the window's pixels: its frame is 2135 × 1333.

## Result

Interleaved A/B, three rounds (`opt-mu-ab2`), uncapped, average fps per window:

| | rest | storm 1 (the worst window) | storm 2 |
|---|---:|---:|---:|
| main, round 1 | 433 | 354 | 394 |
| main, round 2 | 424 | 352 | 392 |
| main, round 3 | 423 | 354 | 392 |
| **branch**, round 1 | **688** | **433** | **515** |
| **branch**, round 2 | **690** | **440** | **507** |
| **branch**, round 3 | **695** | **440** | **515** |

No run throttled.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.16 / 0.42 %, branch 0.07 / 0.26 / 0.37 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-mu-tiersA`,
`-tiersB2`). In order. Minimal has none of what changed and measures the same; Low has the bloom's
pace alone:

| | main | branch |
|---|---:|---:|
| Minimal | 2289 / 2029 / 2116 | 2264 / 2024 / 2114 |
| Low | 1057 / 1005 / 1040 | 1590 / 1226 / 1302 |
| Medium | 544 / 458 / 498 | 1068 / 616 / 715 |
| High | 429 / 357 / 394 | 691 / 437 / 499 |
| Ultra | 347 / 289 / 318 | 494 / 331 / 390 |
| Extreme | 270 / 228 / 248 | 352 / 248 / 289 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the sky and the bloom are still drawn on every frame, so this table shows
what a frame costs when both are due, not the gain):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the sky's texture, each time it is drawn | - | 0.87 | - | 0.85 |
| the scene (4× MSAA, two targets) | 1.52 | 0.66 | 1.92 | 1.07 |
| the bloom's twelve passes, each time they run | 0.12 | 0.10 | 0.11 | 0.11 |
| the canvas | 0.05 | 0.08 | 0.05 | 0.07 |
| **all** | **1.69** | **1.71** | **2.09** | **2.11** |

In the playground at the game's size the mean frame falls from 2.57 to 1.59 ms at rest and from 2.62
to 1.75 ms under a script of play. With the pace switched off (`pace=0`: every frame draws the sky
and the bloom) the branch's frame is main's: 2.57 ms.

## What the cost was made of

Profiled first, on main, in the playground (High, 2135 × 1333; the scene pass 1.55 ms of a 2.5 ms
frame):

| | ms |
|---|---:|
| the sky (the scene with 500 motes in place of 60 000) | 0.88 |
| the 60 000 motes, into the scene's two 4× multisampled targets | 0.65 |
| the same motes with no multisampling | 0.20 |
| the bloom's twelve passes | 0.12 |
| the output pass | 0.05 |

The sky is the largest part and the slowest to change: 23 noise lookups and four star grids at
every pixel, for gas that drifts a hundredth of a unit a second, stars that twinkle under half a
time a second and a lens that turns a third of a degree a second at rest. The frame is also 0.8 ms
longer than its GPU time: fourteen passes to set up on every frame.

## What changed (none of it in the picture)

**1. The sky is held in a texture and drawn at its own pace** (`rendering/nebula-volume.js`
`held`, `post/render-pipeline.js` `sky`, `murmuration-theme.js`). All of it but the shooting stars is
drawn into a texture of the frame's own size, at most 120 times a second and at once when the lens
has turned or moved half a pixel's worth (`src/themes/shared/paced-passes.js`, the same file as on
the other branches of this pass). The post stack's output pass adds that texture to the swarm,
reading it through the same three offsets as the scene (the lens's colour fringe). The swarm is
drawn additively, so the sum is the picture the dome drew under it.

The dome in the scene keeps the shooting stars, which are quick: it draws them on every frame, and
is not drawn at all while there is none, so the scene's multisampled targets are not filled twice a
frame. (A first version kept the dome and had it show the texture. That cost 0.15 ms more than main
on every frame that draws both, which is every frame on a display at 120 Hz or under. As built, such
a frame costs what main's does: the table above.)

Held where the post stack can add it: on WebGPU from Medium up, where the bloom reads the swarm's
own target. On Minimal (no post stack), on Low (its bloom reads the whole frame, sky and all) and on
the WebGL2 backend the dome draws the sky in the scene as before.

**2. The bloom's twelve passes are drawn at the same pace**, on every tier that has them. They are
little GPU time and most of the passes a frame sets up: Low, which has only this change, goes from
1057 to 1590 fps at rest.

Up to a display rate of 120 Hz nothing changes: every frame draws both. Above it the swarm is still
drawn on every frame, over a sky and a bloom at most 8 ms old at 240 Hz (at 144 Hz the pace falls on
every other frame: 14 ms). A hard drop's punch moves the lens, and the sky follows it at once; that
is why a storm gains less than rest.

A frame that draws the sky is about twice as long as one that does not (2.4 and 1.2 ms in the
playground). Both fit a 240 Hz frame's 4.2 ms with room to spare; the late frames above are no more
than main's.

## The look

Nothing to see. Captures of the branch against main's at the same fixed moment, difference in
levels of 255:

| | mean | most in any pixel |
|---|---:|---:|
| High at rest, 2135 × 1333 | 0.017 | 1 |
| a perfect clear, a shooting star falling | 0.030 | 1 |
| a four-line clear | 0.032 | 2 |
| Extreme | 0.020 | 1 |
| Medium | 0.015 | 1 |
| a portrait frame (390 × 844) | 0.021 | 1 |
| Low, Minimal, the WebGL2 backend | 0.000 | 0 |

The one or two levels are rounding: the sky and the swarm were summed in the scene's half floats,
and are now summed in the output pass. The game's shots at the same moments are in
`bench-out\perf-lidopen-high-vsync\shots\` (`murmuration.rest.opt-before.jpg` and `.opt-after.jpg`,
and the same for `storm`).

## Not done

- **The motes without multisampling**: 0.45 ms of the scene. The motes are sprites a pixel or two
  wide, and the four samples are what moves the smallest of them smoothly from pixel to pixel. A
  change of look, and no longer needed.
- **The canvas's own multisampling.** The fleet record lists Murmuration among the themes with a
  4× canvas under a post chain. three r187 draws a full-screen output pass single-sampled by
  itself (the profile's `canvas … s1`), so there is nothing left to take.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-mu-ab2-*` (three rounds),
`opt-mu-vsyncA` and `-vsyncB2` (240 Hz, with shots), `opt-mu-tiersA-*` and `-tiersB2-*`,
`opt-mu-before-passes` and `-passes-storm` (main), `opt-mu-after2-passes` and
`opt-mu-after3-passes-storm`; `builds\mu-w2` (the branch), `builds\main-59bd3d4da`;
`opt\murmuration\pg\probe-1.txt` (the parts), `probe-3.txt` (the branch against main, and the pace
off); `opt\murmuration\shots\` (captures and difference maps) and `opt\murmuration\patch\`. The first
version (the dome shows the texture) is `builds\mu-w1`, `bench-out\opt-mu-ab1-*`, `-vsyncB`,
`-tiersB-*`, `opt-mu-after-passes*` and `probe-2.txt`: 428-433 fps in the worst window.
