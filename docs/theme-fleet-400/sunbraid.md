# Sunbraid at 400 fps on High (2026-12-08)

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Sunbraid clears the bar with no change to its look**, in its usual weather and in wet weather
(the mirror plain, the state the fleet record named as its heaviest): the worst window goes from 311-314 to 628-631 fps, and in wet
weather from 269-270 to 559-560.

Branch `perf/fleet-400-sunbraid`, from main `59bd3d4da`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, uncapped, average fps per window (three rounds in the clock's own weather, two in
wet weather, forced the way the fleet's own-state run forced it):

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main | 342 / 338 / 338 | 328 / 325 / 325 | 314 / 312 / 311 |
| **branch** | **715 / 714 / 713** | **668 / 664 / 667** | **631 / 630 / 628** |
| main, wet weather | 294 / 293 | 281 / 278 | 270 / 269 |
| **branch, wet weather** | **633 / 633** | **590 / 589** | **560 / 559** |

No second of thermal slowdown in any cell; the GPU peaked at 75 to 81 °C.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.07 / 0.05 / 0.05 %, branch 0.00 / 0.00 / 0.16 %, branch in wet weather 0.21 / 0.00 / 0.00 %.
All hold 240.

The tiers stay in order (one run each, rest / storm 1 / storm 2). Every tier gains: the shadow
loops are in all of them, and Low and Minimal, which have no bloom and no air, gain by those alone.

| Tier | main | branch |
|---|---:|---:|
| Minimal | 1529 / 1448 / 1390 | 2048 / 2025 / 2005 |
| Low | 984 / 936 / 900 | 1746 / 1616 / 1539 |
| Medium | 521 / 508 / 491 | 1123 / 1041 / 990 |
| High | 339 / 321 / 314 | 706 / 673 / 629 |
| Ultra | 237 / 227 / 221 | 490 / 461 / 435 |
| Extreme | 194 / 187 / 181 | 394 / 367 / 348 |

Ultra was under the panel's 240 Hz on main (the fleet record's list of tiers under 240) and is far
over it now; Extreme was at 181-194 and is at 348-394.

GPU time per pass, milliseconds a frame (timestamp queries in the game; the profile runs at about 60
frames a second, where the paced passes are still drawn on every frame, so it shows what each costs
when drawn and not its share of an uncapped frame):

| Pass | main, rest | branch, rest | main, storm | branch, storm |
|---|---:|---:|---:|---:|
| the scene (1964 × 1227, 4× multisampled) | 1.75 | 0.89 | 1.94 | 1.05 |
| the light in the air (785 × 490) | 0.34 | 0.34 | 0.35 | 0.35 |
| the bloom (twelve passes) | 0.09 | 0.10 | 0.10 | 0.09 |
| the output to the canvas | 0.09 | 0.09 | 0.09 | 0.09 |
| **all passes** | **2.27** | **1.43** | **2.48** | **1.58** |

## What changed (none of it in the picture)

Captures of the branch and of main at the same moment are the same file, byte for byte (a maximum
difference of 0 of 255): at rest, in wet weather, in a four-line clear, with a twister standing, on
the WebGL2 backend, on Minimal in wet weather, and in a portrait frame.

1. **A shadow loop tests one bounding cylinder for each tower before it walks the tower's tiers.**
   Every tower is a stack of two to four cylinders that shadow the land (44 in all), and every pixel
   of the land asked each of them about each of the three suns: 132 tests a pixel, almost all of them
   answered "in the open", since a tower's shadows are three narrow strips across a wide floor. That
   was 1.15 ms of the land's 1.5. Now the casters are in groups, one for each tower (and one for each
   twister), with a bounding cylinder round each group (`writeGroup()` in `sunbraid-tsl.js`). A pixel
   tests the bound against each sun first: is the tower ahead along the sun's bearing, is the pixel
   inside the strip (with the penumbra's width to spare), and does the ray not pass clear over the
   tower's top (`sbNearBound`). Only then does it walk that tower's tiers, with the arithmetic it had
   before (`nearCasters()`). Wherever the bound says "skip", each tier would have answered exactly 1,
   so the picture is the same; a unit test checks that on 4000 random points and rays, and that the
   bound spares more than nine walks in ten.

   The wet plain's mirror reads the towers the same way (which of them stands in a mirrored sight
   line), and so does a tower's own stone. In the playground the scene pass falls from 1.77 to 0.88 ms
   in the usual weather and from 2.25 to 1.04 ms in wet weather.
2. **The bloom and the light in the air are drawn at their own pace**: at most 120 times a second,
   and at once when the lens has moved half a pixel (`src/themes/shared/paced-passes.js`, the same
   file as on Summer's branch). They are thirteen render passes (twelve for the bloom, one for the
   air), 0.44 ms of GPU time when drawn. Up to a display rate of 120 Hz nothing changes: every frame
   draws them. Above it the scene is still drawn on every frame, and the soft light over it trails
   what moves in the scene by 8 ms at most; the air's gain, the bloom's boost and a flash are applied
   when the frame is put together, so they follow every frame. In the playground the mean frame falls
   from 2.09 to 1.52 ms.

## What the frame's cost was made of

Measured by switching one part of the land's shader off at a time (the land alone on screen, the
scene pass in milliseconds; the whole land 1.52):

| Without | Scene pass | Saved |
|---|---:|---:|
| the suns' visibility (the caster loops) | 0.36 | 1.15 |
| half the fan's rows | 1.34 | 0.18 |
| the crust's cells | 1.43 | 0.09 |
| half the fan's columns | 1.46 | 0.06 |
| the haze | 1.47 | 0.05 |
| the clouds' shadows, the mist, the dust, the pulses, the selenite | 1.51-1.54 | 0.01 or less |

The fleet record's cost census had the land at 1.36 ms of a 2.93 ms frame, the sky at 0.12, and the
towers, gliders and dust at nothing measurable; the post chain with an empty scene took 0.88 ms.

## Not done, and why

- **The fan's far rows are thinner than a pixel** (240 rows spaced evenly in the logarithm of the
  distance: the last 70 of them share the 30 pixel rows under the horizon), so under 4× multisampling
  those pixels are shaded several times over: 0.18 ms for half the rows. Spacing the rows by what the
  lens sees would save most of it, but it moves the land's vertices (the foothills' skyline with them),
  so it is a change of look for a gain the bar no longer needs.
- **The mist's wedges in the air** still test every tower against every sun for each of the air's
  pixels (0.34 ms at 785 × 490). The same grouping would cut it; with the pass paced it is not needed.
- **The headroom is there to spend on the look.** At about 630 fps in its worst window the theme is far over the bar: a
  finer fan, a sharper air march (High's runs at 0.4 of the frame's size) or 4× multisampling's cost on
  a higher tier's look would all fit. Each is a change of look for the owner to choose; none is made
  here.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-sb-ab1-*` (three rounds), `opt-sb-wet1-*`
(wet weather, two rounds), `opt-sb-vsyncA`, `-vsyncB` and `-vsyncwetB` (240 Hz, with shots),
`opt-sb-tiersA-*` and `-tiersB-*`, `opt-sb-before-passes`, `-passes-storm` and `-census` (main),
`opt-sb-after-passes` and `-passes-storm`; `builds\sb-w1` (the branch), `builds\main-59bd3d4da`;
`opt\sunbraid\pg\` (playground probes: `probe-1.txt` the weather states and parts, `probe-e1.txt` the land's
shader part by part, `probe-p1.txt` the grouped loops, `probe-p2.txt` with the paced passes),
`opt\sunbraid\shots\` (captures and difference maps: `main-*.png`, `new-*.png`, `diff-*.png`) and
`opt\sunbraid\patch\` (`p1`-`p4` the change, `e1` the experiment). The game's shots at the same moments are
in `bench-out\perf-lidopen-high-vsync\shots\` (`sunbraid.rest.opt-before.jpg` and `.opt-after.jpg`, and
the same for `storm`).
