# Voltage Storm visual audit · 12 December 2026

The strongest idea in the [original field](VOLTAGE_STORM_VISUAL_OVERHAUL_2026-10.md) was that
the player can see where each piece went. A lock leaves its colour on a tower. A clear releases
that charge into the sky and water. The two receding rows, board-relative aiming, timed weather,
six palettes and charge history remain the basis of the scene.

## What changed

Both frames below use the same camera and the same clock at 20 seconds. The earlier field is above.

![Earlier and revised collector field at 20 seconds](voltage-storm-captures/december-field.jpg)

| Area | Finding | Revision |
| --- | --- | --- |
| Towers | The dark stacks merged with the frame. The smooth cap lost its shape at a strike. Straight guy wires ended in empty water. | Turned the two near frames to show their depth. Added maintenance platforms, bowed cables, footings, copper markers, a central conductor and a segmented crown with a recessed luminous slot. Narrow windings leave a metal lip when charged. |
| Light and motion | Red lights pulsed in unison. Hot highlights spread across the entire field. | Staggered the beacons down the rows. Reflections follow each pair. A packet of light travels down the charged conductor. Local highlights and star points carry more of the strike, with less lens wash. |
| Lightning | Perspective compressed branch detail at the far end. Some channels stopped abruptly in clear air. | Spaced ribbon segments by apparent distance and varied fork length and spread. Channels fade into cloud while the terminal end stays attached. Passing currents can bridge neighbouring towers without changing their charge. |
| Atmosphere | The horizon read as a horizontal band. Stars looked regular and soft at low sky resolutions. | Three ridgelines flank a glowing pass. Mist moves in the valleys. A moving pocket of blue light crosses the cloud layers. Cloud openings control native-resolution stars through the sky texture's alpha. |
| Rain and water | The plain often read as a mirror. Individual rain streaks had little variation. | Wind bands change the rain density and drop length. Short ripples and drop rings interrupt the reflection. The colour of a discharge carries into a double wake. |
| Gameplay | The brightest strokes competed with score, queue and landing guide. | Darkened the solo well and queue, added brass and cool-blue accents to the score panel, and attenuated glare over the board and HUD. The overrides yield to danger and special board states. Piece colours are unchanged. |

## Weather

The storm still moves through its 176-second weather cycle. The level palette drifts a step every
80 seconds. Cloud openings, the lit patch of horizon, inter-tower currents, gusts, and the player's
pace move on different schedules. The blue sample uses the weather at 20 seconds. The other
three samples pin the weather to compare colour and visibility.

![Blue front, rose lull, amber light and green twilight](voltage-storm-captures/december-weather.jpg)

## Event gallery

Read left to right, then down. The aim is to distinguish events by movement, timing and where
the light starts, even if a player sees only one side of the board.

![Fifteen moments in the revised storm](voltage-storm-captures/december-events.jpg)

| Row | Left | Centre | Right |
| --- | --- | --- | --- |
| 1 | Lock sends a coloured thread into a coil | Hard drop lashes two towers and throws spray from the waterline | Single releases one collector |
| 2 | Double answers in two beats | Triple follows the third discharge with spider lightning | Four holds still, then a superbolt draws upward forks from neighbouring towers |
| 3 | Cascade strikes farther out, then travels back in pairs | Combo holds rising arcs between the terminals | Chain break releases the arcs in sequence and sends two waves across the water |
| 4 | A twist alone winds a helix up the mast | A twist with lines lowers a fuller, two-colour funnel into the strikes | Back-to-back connects simultaneous strikes with an amber bridge |
| 5 | Level-up raises two fans of filaments in the next light | Perfect clear opens a rotating eye onto the stars | Game over quiets the rain as the copper signal recedes from the far rows toward the player |

A delayed perfect-clear notification opens the eye without repeating the four-line pause.
The game-over light lives in the render table only. A new lock or clear cancels it immediately.
Reduced motion suppresses the extra relay, splash, passing bridges and signal stagger. Reduced
flashing keeps the red lamps steady and removes the rapid return strokes.

## Live board

This is the single-player game after six hard drops. The perfect and back-to-back clears were
triggered on the live theme to test overlapping highlights independently of the score.

![Score, previews, piece and landing guide during overlapping effects](voltage-storm-captures/december-solo.jpg)

## Reproduction and checks

Run `npm run dev:playground` and open
`/playground.html?effect=voltage-storm&hud=0&maxFps=30&t=20`. Replace the final time parameter
with any row below. Remove `t` for live weather or use `demo=1` to exercise a loop of locks and clears.

| Shot | Parameters |
| --- | --- |
| Double | `t=20&event=clear&lines=2&eventAge=0.44&locks=6` |
| Four, upward answer | `t=57&event=quad&eventAge=0.854&locks=6` |
| Cascade on WebGL2 | `t=34&event=cascade&eventAge=0.54&lines=2&forceWebGL=1` |
| Broken chain | `t=41&event=break&eventAge=0.25&combo=6&locks=9` |
| Level-up | `t=34&event=levelUp&eventAge=1.48` |
| Perfect | `t=45&event=perfect&eventAge=4` |
| Last light | `t=51&event=gameOver&eventAge=1.94&combo=5&locks=6` |

The [Blender generator](../scripts/blender/voltage_storm_crown.py) exports one closed,
bevelled sector. The tower geometry repeats it 20 times and instances the finished tower.
The icon uses the T-spin at `t=35&quality=Extreme&icon=1&locks=6&event=twist&eventAge=0.42&iconFov=24&iconPitch=0.05&iconYaw=-0.017`
in a 1024 px square, clipped to a disc and reduced to 512 px with saturation 1.42 and brightness 1.07.
The PNG master and AVIF runtime copy share the same frame.

The 48 gameplay slots retain their identities. Both bolt draws read a compact list of visible
slots. On High, the idle scene submitted one dormant instance in each draw. The live four-line
answer submitted 20 per draw, and the overlapping back-to-back capture submitted 24.
The scene reuses the same geometries, materials and GPU buffers.

Chrome DevTools captures checked WebGPU, forced WebGL2, reduced motion, portrait (390 × 844),
ultrawide (1680 × 720) and the live solo board. The playground reported ready with no GPU
validation errors. The live game logged Chromium's Windows power-preference warning.

A short High-tier check used Chrome on NVIDIA Blackwell at 1280 × 720 with a 30 FPS cap,
1.3 seconds of settling and 5.45 seconds per sample window. The revised field had a median
frame interval of 33.3 ms and a 95th percentile of 34.0 ms in both idle and demo windows.
The earlier field measured 33.3 ms median, with 95th percentiles of 34.3 and 33.5 ms.
The demo window covers early locks and clears. Only five GPU timestamps arrived per window.
These numbers establish pacing at the cap on this device. Uncapped throughput, integrated GPUs
and physical phones remain unmeasured.
