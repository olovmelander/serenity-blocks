# Kaleidosonic at 400 fps on High (2026-12-09): the temple in two fields when frames outrun the panel

Part of the optimization pass the fleet record sets up
([THEME_FLEET_240_2026-12.md](../THEME_FLEET_240_2026-12.md), §15). The bar: 400 fps or more in the
worst window on High, and a theme at least as stunning as before.

**Kaleidosonic reaches the bar: its worst window, the trance, goes from 306-311 to 478-493 fps**,
and rest from 466-478 to 823-830.

**How, in one sentence: when frames come faster than a 240 Hz panel shows them, each frame marches
half of the temple's pixels and keeps the other half from the frame before.** This is not a cheaper
whole frame, and it should be read as what it is:

- **At 240 frames a second or slower nothing changes.** Every frame is whole, as on main: a panel of
  60, 120, 144 or 240 Hz that the frames are locked to never sees a split frame.
- **Above about 276 frames a second** the picture is marched in two fields, a checker of 2 × 2
  pixel blocks, one field a frame. Every pixel on screen is from this frame or the last one. At 480
  fps each pixel is still marched 240 times a second.
- **A still moment is the same picture, pixel for pixel.** In motion a split frame lies between two
  whole frames 2 ms apart ("What changes in the look" has the figures and what it looks like).

Branch `perf/fleet-400-kaleidosonic`, measured against main `f96c5c8fc` on the record's machine in
Performance mode, on AC, lid open, GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5).

## Result

Interleaved A/B, three rounds (`opt-ks2-ab`), uncapped, average fps per window:

| | rest | storm 1 | storm 2 (the worst window) |
|---|---:|---:|---:|
| main, round 1 | 478 | 358 | 311 |
| main, round 2 | 467 | 351 | 309 |
| main, round 3 | 466 | 349 | 306 |
| **branch**, round 1 | **830** | **585** | **485** |
| **branch**, round 2 | **827** | **584** | **493** |
| **branch**, round 3 | **823** | **580** | **478** |

No run throttled.

At the panel's 240 Hz (`--vsync=1 --target-fps=240`) every frame of the branch is whole. Late frames
in rest / storm 1 / storm 2: main 0.14 / 0.05 / 0.10 % (`opt-ks2-vsyncA`), branch 0.00 / 0.21 /
0.10 % (`opt-ks2-vsyncB`). Both under 0.5 %.

The tiers, rest / storm 1 / storm 2, main and the branch in the same hour (`opt-ks2-tiersA`,
`-tiersB2`). In order on both:

| | main | branch |
|---|---:|---:|
| Minimal | 2674 / 2131 / 1890 | 3586 / 3200 / 2891 |
| Low | 1533 / 1107 / 943 | 2413 / 1822 / 1620 |
| Medium | 582 / 481 / 439 | 1207 / 837 / 689 |
| High | 466 / 349 / 304 | 833 / 587 / 498 |
| Ultra | 341 / 259 / 221 | 594 / 424 / 366 |
| Extreme | 265 / 206 / 171 | 460 / 277 / 174 |

Extreme's second storm is main's: there the split frames themselves fall under 253 a second, so the
fields end and every frame is whole again. Ultra's storms stay in fields because its split frames
come faster than that.

GPU time per pass in the game, milliseconds a frame (timestamp queries), rest / storm. The profile
reads its timers on every frame and so draws under 240 frames a second, where the branch's frames
are whole (`opt-ks2-B-passes`, `-passes-storm`: the scene 1.42 / 2.36 ms, as on main); for the
third column the fields were held on while it ran (`opt-ks2-Bf-passes`, `-passes-storm`):

| | main | branch, in fields |
|---|---:|---:|
| the scene: the temple's march | 1.45 / 2.39 | 0.78 / 1.26 |
| the scout pass (one texel for sixteen pixels: where a block's march may start) | 0.12 / 0.18 | 0.12 / 0.17 |
| the output pass, into a target of its own for the FXAA to read | 0.08 / 0.08 | 0.08 / 0.08 |
| the FXAA, to the canvas | 0.06 / 0.07 | 0.06 / 0.08 |
| the light map (256 × 256) | - / 0.05 | - / 0.04 |
| the bloom's twelve passes | 0.09 / 0.09 | 0.06 / 0.11 |
| **all** | **1.80 / 2.86** | **1.10 / 1.74** |

In the playground at the game's buffer size (1964 × 1227, `opt\kaleidosonic\pg\probe-p3.txt`) the
mean frame falls from 2.96-3.05 to 1.94-2.01 ms in a held trance and from 2.14-2.17 to 1.48-1.49 ms
at rest, with 98 % of the frames in fields; with the fields forced on every frame it is 1.98-2.02
ms. On the WebGL2 backend, at an odd height, a held trance falls from 2.83-3.14 to 2.08-2.12 ms
(`probe-p3-gl.txt`).

## What changed

**1. The temple is marched in two fields when frames outrun a 240 Hz panel**
(`kaleidosonic-fields.js`, `kaleidosonic-temple.js`, `kaleidosonic-post.js`).

- *The fields.* A checker of 2 × 2 pixel blocks. The blocks are the rasteriser's own quads, so a
  block is marched whole or not at all and the shader's derivatives never straddle the two fields.
- *How a field rests.* Not by a branch in the shader: the four pixels of a quad run together, so a
  branch or a discard saves nothing. A mask drawn first writes the depth buffer over the resting
  blocks, and the temple's quad, behind it, fails the depth test there before its shader runs. The
  scene pass keeps its colour on a split frame (the depth is cleared and the mask written anew).
- *When.* The pace is judged on the mean of about the last 32 frames. The fields begin when it is
  under 3.62 ms (276 frames a second) and end when it is over 3.96 ms (253). A frame that comes more
  than 8.3 ms after the last keeps nothing of it and is drawn whole, whatever the mean.
- *When never.* The first frame, the frame after a new buffer size, a temple that was hidden, the
  pass-through pipeline (it clears every frame, so the fields are switched on only by the post chain
  that keeps the picture), and a theme that pauses: it draws its last frame once more, whole.
- *The WebGL2 backend.* three counts that backend's rows from the other end, which shifts the
  blocks off the quads by one row when the height is odd; the mask corrects for it.

**2. The bloom is drawn at its own pace** (`kaleidosonic-post.js`,
`src/themes/shared/paced-passes.js`; the first day's change): at most 120 times a second, and at
once when the lens has turned or moved.

**3. The light map is drawn at most 120 times a second** (`kaleidosonic-light.js`; the first day's
change).

The playground has new switches: `fields=0|1` holds the march whole or in fields whatever the frame
rate, `fieldAge=<ms>` draws the picture one split frame shows (the whole frame drawn that long
before `t`, one field of the frame at `t` over it, then held), and `early=<ms>` lays a fixed frame's
events out for the frame that long after it, so the two whole frames of a pair can be captured.
The theme's diagnostics report the fields' state and how many frames were split.

## What changes in the look

**At 240 frames a second or slower: nothing.** The branch's frames are whole, and a capture is
main's picture.

**A still moment: nothing.** With the fields forced on and the clock held, the picture is the whole
frame's pixel for pixel (maximum difference 0 of 255): High in a held trance and at rest at 1964 ×
1227, High at 1280 × 800, Minimal, a 390 × 844 portrait frame in a quad's dive, and the WebGL2
backend at 1281 × 801, where the only pixels that differ are the playground's own frame counter
(`opt\kaleidosonic\pg\f0-*`/`f1-*`, `s-*`). The console is clean on both backends.

**In motion, above 276 frames a second: a split frame lies between two whole frames.** Half of its
pixels are one frame old. Measured in the playground against the whole frame of the same moment
(difference of 255; share of pixels that differ by more than 8), beside how much the whole frame
before it differs:

| | the frame before | the split frame |
|---|---:|---:|
| a held trance, fields 2.1 ms apart (480 fps) | mean 5.3, 14.5 % | mean 3.1, 8.7 % |
| a held trance, 3.6 ms apart (the pace at which the fields begin) | mean 6.8, 19.6 % | mean 4.2, 12.2 % |
| a quad's dive, 2.1 ms apart | mean 3.4, 8.1 % | mean 1.7, 4.8 % |
| a quad's dive, 3.6 ms apart | mean 4.5, 11.6 % | mean 2.5, 7.1 % |

A trance changes that much in 2 ms by itself: the kaleidoscope wheels and its lights pulse. At
eight times zoom the split frame's lines and edges are the whole frame's, unbroken; where the light
is pulsing, flat colour carries a faint grain two pixels wide, a few levels deep, that swaps places
on the next frame (`zpair-trance-21.png`). I could not see it at the game's size. It is a real
difference all the same: a player above 276 frames a second gets each pixel marched on every
second frame.

## Why this and not a cheaper frame

The worst window was 3.2 ms a frame and the bar is 2.5. Of the storm's 2.86 ms of GPU time, 2.39 is
the temple: one full-screen march, a hit's shading, a walk of ten cells for the jewels and their
beams, and the strikes' light. The scene has no other part to draw nearer first, to hold in a
texture or to move to a map of its own, and the lens moves in every frame of a trance. The first
day's measurements stand: a hit's shading is 0.36 / 0.53 ms (rest / trance), the jewels' walk 0.37 /
0.39, and neither can go without a change every player would see at every frame rate. Fewer pixels
(High's pixel ratio from 1.15 to under Medium's 1.0) is a plain trim.

The first day's record weighed "the temple marched on every second frame above 200 fps and held
between" and did not take it: a player at 240 Hz would have got a temple at 120. The fields differ
in the two things that mattered there. They begin only above the panel's own rate, so a player at
240 Hz gets every frame whole; and no frame is a repeat, since every frame marches half of the
picture anew.

## Measured and changed on the way

- **The pace judged frame by frame** (twelve fast frames in a row to begin, three late ones to
  end): a browser that draws as fast as it can hands out its frames in bursts, half a millisecond
  apart and then four, so the fields kept ending. 38 % of a held trance's frames were whole and the
  mean frame was 2.16-2.36 ms. Judged on the mean it is 1.94-2.01 ms with 98 % in fields
  (`probe-p2.txt`, `probe-p3.txt`).
- **The first split-frame captures understated the motion**: the playground laid the older frame's
  events out on a schedule of its own, so both frames showed a dive at the same age. `early` and
  `fieldAge` now draw the frame that was really drawn before; the table above is from those.

## A finding outside this change: Kaleidosonic at Low can freeze as it takes over

In the tier runs the bench's Low cell stopped answering now and then: the page froze, frames and
timers both, at the moment the theme before it (the bench's anchor, Nimbus Veil) was retired and
Kaleidosonic ran alone, uncapped. It is not from this change: **main's own build did it in 2 of 14
Low cells** (`opt-ks2-mainLow`), the branch in 5 of 29 (`opt-ks2-tiersB`, `-lowB`, `-tiersB2`,
`-rep`, `-wd`, `-dbg`). The branch's Minimal did not in 6 cells, nor did any other tier in the runs
above. The renderer process does not crash; nothing is written to the console; a log written once
a second from the theme's own frame stops at that moment (`opt-ks2-dbg-Low9`). I did not find the
cause. It is open, and it is worth its own look: whether a player can meet it, or only the bench's
uncapped window.

## Not taken

- **The bloom let trail a wheeling lens by one of its own texels**: about 0.14 ms in the trance.
  Nothing to see in it; it needs an option in the shared pace. Not needed for the bar now.
- **The march under the board's card at a coarser grain**: at most 0.35 ms, and the theme would
  have to know where the card is in every layout and how see-through the player has set it.
- **The FXAA worked into the output pass**: 0.1 ms, and the thin lit lines it was chosen for
  (fleet record, §9) would be smoothed before the tone curve, not after.
- **Motion-aware filling of the resting field** (moving the kept pixels by the lens's turn): it
  would shrink the split frame's difference further. It needs the march's depth kept beside the
  colour and a second read of it; not built.

## Raw data

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `bench-out\opt-ks2-ab-*` (three rounds),
`opt-ks2-vsyncA` and `-vsyncB` (240 Hz, with shots), `opt-ks2-tiersA-*`, `opt-ks2-tiersB2-*` (the
ladder used) and `opt-ks2-tiersB-*` (the first run: its Low cell froze twice and a leftover browser
disturbed the cells after it), `opt-ks2-A-passes` and `-passes-storm` (main), `opt-ks2-B-*` (the
branch, whole frames), `opt-ks2-Bf-*` (the branch, fields held), `opt-ks2-lowB`, `opt-ks2-rep-*`,
`opt-ks2-wd-*`, `opt-ks2-dbg-*` and `opt-ks2-mainLow*` (the Low cell repeated);
`builds\ks-w2` (the branch), `builds\main-f96c5c8fc`, `builds\ks-w2dbg` (the branch with a
once-a-second log); `bench-out\perf-lidopen-high-vsync\shots\kaleidosonic.{rest,storm}.opt-{before,after}.jpg`;
`opt\kaleidosonic\pg\` (`probe-e5.txt`: the experiment; `probe-p2.txt`, `probe-p3.txt`,
`probe-p3-gl.txt`: the pace; `f0-*`, `f1-*`, `s-*`: still moments; `w-*`, `s-*-a21`, `s-*-a36`: the
pairs in motion; `zpair-trance-21.png`: the zoom) and `opt\kaleidosonic\patch\` (`p1`: the first
day's change; `e1` to `e5`: the experiments; `p2` to `p4`: the fields). The first day's bench is
`opt-ks-*` (main `dac229cac`).
