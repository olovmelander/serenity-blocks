# High Coast at 400 fps on High (2026-12-09)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**High Coast clears the bar**: the worst window goes from 351-370 to 501-525 fps, and rest from
365-385 to 532-575. One small change of look: the haze of the sun's shafts is a little smoother.

Branch `perf/fleet-400-high-coast`, measured against main `dac229cac` on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale
1.5). High Coast's High draws 1.15 times the window's pixels: its frame is 1964 × 1227.

## Result

Interleaved A/B, three rounds (`opt-hc-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 |
|---|---:|---:|---:|
| main, round 1 | 385 | 370 | 374 |
| main, round 2 | 369 | 357 | 354 |
| main, round 3 | 365 | 356 | 351 |
| **branch**, round 1 | **575** | **546** | **525** |
| **branch**, round 2 | **565** | **541** | **521** |
| **branch**, round 3 | **532** | **508** | **501** |

No run throttled. Both sides fall a little from round to round (the machine had just started and
was warming up); the branch's slowest window (501) is 30 % above main's fastest (385).

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.21 / 0.05 %, branch 0.07 / 0.00 / 0.26 %. Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-hc-tiersA`,
`-tiersB`). In order. Minimal and Low have neither a bloom nor shafts and nothing of theirs
changed; at half a millisecond a frame their cells differ by this much from run to run. Medium has
the bloom's pace alone:

| | main | branch |
|---|---:|---:|
| Minimal | 2082 / 2048 / 2057 | 1988 / 2133 / 2111 |
| Low | 1682 / 1579 / 1531 | 1838 / 1713 / 1674 |
| Medium | 800 / 775 / 744 | 983 / 943 / 919 |
| High | 367 / 356 / 355 | 563 / 535 / 526 |
| Ultra | 255 / 249 / 251 | 391 / 369 / 361 |
| Extreme | 197 / 194 / 194 | 293 / 275 / 275 |

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the shafts' map and the bloom are still drawn on every frame, so this table
shows what a frame costs when both are due):

| | rest, main | rest, branch | storm, main | storm, branch |
|---|---:|---:|---:|---:|
| the scene (4× MSAA) | 1.49 | 1.48 | 1.45 | 1.51 |
| the output pass (on main it marches the shafts) | 0.85 | 0.08 | 0.53 | 0.10 |
| the shafts' map (982 × 613), each time it is drawn | - | 0.22 | - | 0.17 |
| the bloom's twelve passes, each time they run | 0.09 | 0.08 | 0.09 | 0.09 |
| the land's shadow maps (drawn now and then) | 0.00 | 0.01 | 0.07 | 0.07 |
| **all** | **2.43** | **1.87** | **2.15** | **1.93** |

So a display at 120 Hz or under, where every frame draws everything, gains too: 0.56 ms a frame at
rest. In the playground at the game's size the mean frame falls from 2.77-2.84 to 1.85-1.89 ms at
rest and from 2.85-2.89 to 1.90-1.92 ms under a script of play; with the pace switched off
(`pace=0`) it is 2.37-2.45 ms.

## What the cost was made of

The fleet's profile had High Coast's output pass at 0.84 ms, where an output pass elsewhere costs
0.05 to 0.10. It held the sun shafts' march: at every pixel of the frame, fourteen steps toward the
sun's place on screen, each a read of the scene's colour and of its depth. That is 68 million
texture reads a frame for a wide, soft glow.

## What changed

**1. The shafts are marched into a map of their own, at half the frame's size**
(`high-coast-post.js`, `SHAFT_MAP_SCALE`). The same march, a quarter as many times; the output pass
reads the map once, with a linear filter. The map is marched only while the sun shows, as the
output pass marched only then.

**2. The bloom and the shafts' map are drawn at their own pace**
(`src/themes/shared/paced-passes.js`, the same file as the other themes of this pass): at most 120
times a second, and at once when the lens has turned or moved half a pixel's worth. Up to a display
rate of 120 Hz every frame draws both. Above it the scene is still drawn on every frame, under a
glow at most 8 ms old at 240 Hz.

The march's jitter (one hash a pixel) is now worked out once, before its loop: the same value,
fourteen fewer hashes.

## The look

One change, and a small one: the shafts' haze. The march jitters its steps by a hash of the pixel,
which showed as a fine grain in the haze over the islands and the sea toward the sun. At half size
and filtered, the grain is softer and the haze smoother; the shafts' shape and strength are the
same. Captures of the branch against main's at the same fixed moment, difference in levels of 255:

| | mean | most in any pixel |
|---|---:|---:|
| High, the golden hour (the sun in the frame), 1964 × 1227 | 0.205 | 8 |
| the same on the WebGL2 backend | 0.208 | 8 |
| Ultra | 0.206 | 8 |
| four lines cleared | 0.175 | 7 |
| sunset | 0.025 | 2 |
| a portrait frame (390 × 844) | 0.056 | 7 |
| morning, the light night, Medium | 0.000 | 0-1 |

Where they differ by more than two levels is 1.5 % of the frame at the golden hour, all of it in the
band of haze under the horizon. Side by side at three times their size:
`opt\high-coast\shots\pair-half-isl.png` (the islands toward the sun: main left, the branch right)
and `pair-half-s2.png` (the sun and its sky). With the map at the frame's full size the captures
matched main's to one level everywhere (`b1-*`, `diff-*` in the same folder); half size was chosen
because it also makes every frame that draws the map cheaper, on any display, and the haze reads
the same or better.

The game's shots at the same moments are in `bench-out\perf-lidopen-high-vsync\shots\`
(`high-coast.rest.opt-before.jpg` and `.opt-after.jpg`, and the same for `storm`).

## Not done

- **The scene pass** (1.49 ms under 4× multisampling) is untouched. The theme is 100 fps above the
  bar without it.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-hc-ab1-*` (three rounds),
`opt-hc-vsyncA` and `-vsyncB` (240 Hz, with shots), `opt-hc-tiersA-*` and `-tiersB-*`,
`opt-hc-before-passes` and `-passes-storm` (main), `opt-hc-after-passes` and `-passes-storm`;
`builds\hc-w1` (the branch), `builds\main-dac229cac`; `opt\high-coast\pg\probe-1.txt` (the map at
full size), `probe-2.txt` (as built, and the pace off); `opt\high-coast\shots\` (captures,
difference maps and the 3× pairs) and `opt\high-coast\patch\`.
