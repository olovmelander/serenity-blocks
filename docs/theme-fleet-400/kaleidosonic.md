# Kaleidosonic toward 400 fps on High (2026-12-09): faster at rest, not at the bar

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Kaleidosonic is faster at rest and does not reach the bar.** Rest goes from 470-483 to 516-519
fps. The worst window, the trance, stays where it was: 314-318 fps on main, 315-319 on the branch.
Nothing changes in the picture, and up to a 120 Hz display nothing changes at all. The rest of the
way is 0.66 ms of a 3.16 ms frame, and the frame is one march of the temple at every pixel: what is
left of that size draws a cheaper temple (below).

Branch `perf/fleet-400-kaleidosonic`, from main `dac229cac`. Measured on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-ks-ab1`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 483 | 366 | 318 |
| main, round 2 | 470 | 358 | 314 |
| main, round 3 | 473 | 361 | 314 |
| **branch**, round 1 | **519** | **367** | **319** |
| **branch**, round 2 | **517** | **365** | **317** |
| **branch**, round 3 | **516** | **366** | **315** |

No run throttled.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`), late frames in rest / storm 1 / storm 2:
main 0.00 / 0.10 / 0.10 % (`opt-ks-vsyncA2`), branch 0.00 / 0.00 / 0.00 % (`opt-ks-vsyncB`). Both
under 0.5 %. (A first run of main's cell, `opt-ks-vsyncA`, drew 32 frames a second from start to
end, for a reason I did not find; its repeat ran at 240 and is the one used.)

The tiers, rest / storm 1 / storm 2, main and the branch on the same day (`opt-ks-tiersA`,
`-tiersB`). In order. Minimal and Low have no bloom and measure the same:

| | main | branch |
|---|---:|---:|
| Minimal | 2768 / 2168 / 1954 | 2743 / 2150 / 1943 |
| Low | 1569 / 1143 / 980 | 1567 / 1144 / 977 |
| Medium | 676 / 504 / 447 | 784 / 542 / 446 |
| High | 475 / 357 / 305 | 512 / 363 / 310 |
| Ultra | 347 / 263 / 223 | 367 / 264 / 228 |
| Extreme | 270 / 210 / 175 | 285 / 207 / 180 |

GPU time per pass, milliseconds a frame averaged over the profile's frames (timestamp queries in
the game), on main (`opt-ks-before-passes`, `-passes-storm`):

| | rest | storm |
|---|---:|---:|
| the scene: the temple's march at every pixel | 1.41 | 2.29 |
| the scout pass (one texel for sixteen pixels: where a block's march may start) | 0.12 | 0.17 |
| the output pass, into a target of its own for the FXAA to read | 0.08 | 0.08 |
| the FXAA, to the canvas | 0.06 | 0.06 |
| the light map (256 × 256; drawn in 91 % of the storm's frames) | - | 0.06 |
| the bloom's twelve passes | 0.09 | 0.10 |
| **all** | **1.77** | **2.76** |

On the branch (`opt-ks-after-passes`, `-passes-storm`) the bloom's passes average 0.05 ms at rest,
and the light map is drawn in 63 % of the storm's frames. The scene pass is the same code on both.
(It read 1.52 and 2.53 ms in the branch's profile: the trance each profile catches is not the same
moment.)

In the playground the mean frame falls from 2.31-2.35 to 2.04-2.06 ms at rest, from 2.93-3.00 to
2.79-2.82 ms in a held trance and from 2.63-2.85 to 2.35-2.36 ms under a script of play
(`opt\kaleidosonic\pg\probe-2.txt`).

## What changed

**1. The bloom is drawn at its own pace** (`kaleidosonic-post.js`,
`src/themes/shared/paced-passes.js`): at most 120 times a second, and at once when the lens has
turned or moved. Up to a display rate of 120 Hz nothing changes. Above it the temple is still
marched on every frame and the glow over it is at most 8 ms old.

**2. The light map is drawn at most 120 times a second** (`kaleidosonic-light.js`). It holds how
much of the core's light reaches each point of the temple, and was drawn again in every frame in
which the temple's shape had changed: nine frames in ten of a trance. A draw the renderer skips is
tried again on the next frame, as before.

The playground has two new switches: `pace=0` draws both on every frame, and `fxaa=1` adds the
FXAA the game gives this theme from Medium up.

## What changed in the look

Nothing. At a capture's 30 frames a second every frame is due, so the branch's picture is main's.

## Why the trance does not gain

In a trance the kaleidoscope wheels: the eye rolls at 4° to 14° a second
(`kaleidosonic-world.js`, `this.turn`), and a hard drop kicks it. The pace gives way at once when
the lens has turned 0.02° (half a pixel), so at 316 fps the bloom is due on every frame or every
second one: the storm's profile shows the bloom at its full 0.09 ms, where at rest it averages
0.05. The light map is paced by the clock
alone and does skip frames there, but it is 0.06 ms of the frame.

## Why it is not at the bar

The worst window is 3.16 ms a frame; the bar is 2.5. Of the storm's 2.76 ms of GPU time, 2.29 is
the temple: one full-screen march, a hit's shading (four taps for the normal, one for the
occlusion, the orbit trap), a walk of ten cells for the jewels and their beams, and the strikes'
light. The scene has no other part to draw nearer first, to hold in a texture or to move to a map
of its own, and the lens moves in every frame of a trance. Measured in the playground (rest /
trance, of a scene pass of 1.43-1.46 / 2.07-2.09 ms):

| | ms |
|---|---:|
| a hit's shading (a flat colour in its place) | 0.36 / 0.53 |
| the jewels' walk | 0.37 / 0.39 |
| the FXAA (its pass and the output pass's own target) | 0.07-0.10 |

The march cannot be cut short without a change of look: the stone's shading reads how many steps
the march took (its occlusion), and at the far limit the fog still lets 4 to 8 % through.

## Not taken

None of these reaches the bar alone, and the first two change what a player sees:

- **Fewer pixels.** The march's cost follows the pixel count. From 316 to 400 fps takes about a
  third of them: High's pixel ratio from 1.15 to below Medium's 1.0. A plain trim.
- **The temple marched on every second frame above 200 fps and held between.** It would reach the
  number. It gives nothing to a player under 120 fps, and a player at 240 Hz gets a temple at 120.
- **The bloom let trail a wheeling lens by one of its own texels** (0.1°, not 0.02°): the bloom
  would be paced in the trance too. About 0.14 ms (316 to about 330 fps), estimated from the gain
  at rest. Nothing to see in it; it needs an option in the shared pace.
- **The march under the board's card at a coarser grain.** The card covers 16 % of the frame and
  lets a faint ghost of the temple through. At most 0.35 ms, and the theme would have to know
  where the card is in every layout and how see-through the player has set it.
- **The FXAA worked into the output pass**: 0.1 ms, and the thin lit lines it was chosen for
  (fleet record, §9) would be smoothed before the tone curve, not after.

The last three together are about 0.6 ms on paper: about 390 fps, still under the bar.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-ks-ab1-*` (three rounds),
`opt-ks-ab0-*` (a first round), `opt-ks-vsyncA2` and `-vsyncB` (240 Hz, with shots),
`opt-ks-tiersA-*` and `-tiersB-*`, `opt-ks-before-passes` and `-passes-storm` (main),
`opt-ks-after-passes` and `-passes-storm`; `builds\ks-w1` (the branch), `builds\main-dac229cac`;
`opt\kaleidosonic\pg\probe-1.txt` (the states), `probe-2.txt` (the branch against main),
`probe-e2.txt` and `probe-e3.txt` (the temple without a hit's shading, without the jewels' walk) and
`opt\kaleidosonic\patch\` (`p1`: the change; `e1` to `e4`: the experiments).
