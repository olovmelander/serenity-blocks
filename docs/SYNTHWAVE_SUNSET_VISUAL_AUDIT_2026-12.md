# Synthwave Sunset visual audit

12 December 2026 · [Earlier pier work](SYNTHWAVE_SUNSET_VISUAL_OVERHAUL_2026-10.md) · [Theme source](../src/themes/synthwave-sunset/)

The opening frame had a strong silhouette and a convincing reflection. In play, the haze swallowed the lower wheel, the sun lost its stripes, and the board covered the coaster's best curve. The new framing gives the left side to the rides and sun, the right side to the illuminated pavilion and sign, and the quiet centre to the falling piece.

## Opening frame

Same WebGPU playground framing test at 1440 × 810, High, seed 42, 12 seconds. The dark rectangle stands in for the board. The actual solo interface appears below.

| Before | After |
| --- | --- |
| [![Original scene](synthwave-sunset-captures/dec-before.jpg)](synthwave-sunset-captures/dec-before.jpg) | [![Revised scene](synthwave-sunset-captures/dec-after.jpg)](synthwave-sunset-captures/dec-after.jpg) |

![Live solo game with a stack, ghost, queue and score](synthwave-sunset-captures/dec-solo.jpg)

## What changed

| Area | Finding | Treatment |
| --- | --- | --- |
| Ferris wheel | Flat light bands made the cabins hard to count. The thin hub and rims faded into the sun. | Twenty hanging lantern cabins pivot as the wheel turns. Rolled rims, alternating paints, diamond braces, a star hub and a second neon outline keep it legible in silhouette. A full turn takes 101 seconds. |
| Wheel lighting | Small points looked alike from the beach. | 424 instanced bulbs include eight along each spoke. Larger cores and softer halos distinguish the chases from the continuous pink neon. The ring changes colour with the evening and levels. |
| Sun and sky | Haze flattened the sun into the horizon. Straight streaks gave little sense of depth. | Widening, filtered gaps cut the lower disc. Tinted rays, wind-sheared cirrus, broken cloud banks, clearer stars and tighter bloom separate the distance from the ironwork. |
| Roller coaster | The board hid the first hill. The train was hard to follow over the crest. | Moved the hill into the gap beside the wheel, aligned the cars with their travel, added seats and wheels and picked out the rail and charged section of the lift in lights. |
| Pavilions | Solid yellow arches and plain roof edges lacked detail close to the camera. | Mullions, radial fanlights, recessed frames, lit dome ribs and paired cornices frame warm interiors. The near dome clears the score panel in the tested landscape layout. |
| Pier and promenade | Pilings looked repetitive. The edge sign, poles and palms crowded each other. | Braced and banded the supports, picked up wet highlights, aligned bulbs with the sag of the cables, lit the lamp globes and framed the vertical PIER sign between the dome and palms. Kept the walking crowd and adjusted fronds and contact shadows. |
| Sailboats and gulls | Flat sails and low-contrast birds disappeared in the haze. | A curved mainsail, jib, painted reef band and shaped hull rock with the water. Corrected the heading and tuned the gull shading against the sky. Kept the wingbeats, flight paths and roosting behaviour. |
| Water and beach | Even parallel surf lines and a uniform sheen made the shore look still. | Breakers curl and leave a thin moving sheet, lace-like foam and a tidemark. The wash advances and drains at different speeds. Short glints break the reflected light in the sea while the wet sand holds longer streaks. |
| Interface and picker | The score area and preview lacked the pier's colours. A bright background could compete with the ghost. | The regular solo board gets a navy well, pink rim, warm score labels and mint next-piece accent. Kept the seven glossy piece colours and the game's danger treatment. Re-captured the picker icon from the scene. |

The [Blender generator](../scripts/blender/synthwave_pier.py) produces the cabin, hull and sail in [pier.json](../src/themes/synthwave-sunset/assets/pier.json). They share the existing wheel and boat draws. See [asset notes](../src/themes/synthwave-sunset/assets/ATTRIBUTION.md) for reproduction.

## The changing evening

The sun starts at sunset and moves through afterglow to night, then returns through sunset to golden hour. With no levels, one stop takes 92 seconds and the full trip takes 552 seconds. Each level eases the clock forward another quarter stop.

| Night at 184 seconds | Golden hour at 460 seconds |
| --- | --- |
| [![Crescent and neon reflections](synthwave-sunset-captures/dec-night.jpg)](synthwave-sunset-captures/dec-night.jpg) | [![Gulls over the golden bay](synthwave-sunset-captures/dec-gold.jpg)](synthwave-sunset-captures/dec-gold.jpg) |

Other changes run on independent clocks. The sunset palette moves between tangerine, flamingo, ember and peach every 86 seconds. Weather changes every 63 seconds between streaks, rippled clouds, clear sky and cloud towers with distant heat lightning after dark. The sea changes strength every 47 seconds. The wheel changes its lighting pattern every 27 seconds between a classic chase, pinwheel, expanding rings, spectrum and glitter. The combinations change between visits to the same hour.

[Wide view of the surf and boats on WebGL2](synthwave-sunset-captures/dec-bay.jpg)

## How play lights the pier

The old standalone combo callback had no visible response and game over lacked a closing cue. Short actions now stay close to the deck and wheel. Larger clears spread up and out into the sky. Shell positions account for the camera, well and screen edges. The outer sparks can pass behind the foreground palms.

| Trigger | Visual response |
| --- | --- |
| Piece lock | Two chases in the piece colour leave the part of the rim corresponding to its column. The staged event keeps a copy of the piece data. |
| [Hard drop](synthwave-sunset-captures/dec-drop.jpg) | Distance scales a fast travelling pulse and a low spray from the pier. |
| Single | One radial beat and one shell from a rotating selection. |
| Double | Two beats and a matched pair of simultaneous bursts. |
| Triple | Three beats, a fan of two chrysanthemums and a higher palm. |
| Four lines | Four beats, an ascending volley and a gold brocade crown. |
| Cascade | Successive waves add a rim chase, rising comets from the deck and fuller bursts. |
| Combo | A moving band lights the arched windows and strings. Its strength follows combo depth. |
| Consecutive clearing locks | A gold arc grows on the rim while the train climbs its illuminated lift. Breaking a chain of three releases the train. Ten earns a second lap. |
| Twist | Lilac and mint jets spiral off the wheel. A twist without lines gets a shorter spin. |
| Back-to-back | Repeating rings and a growing fan of lasers sweep from the hub. |
| [Level up](synthwave-sunset-captures/dec-level.jpg) | Crossing searchlights, a broad gold pulse, a ringed shell and a mint ring accompany the new neon colour and advance of the evening. |
| Sustained fast play | Light builds across the midway. At peak intensity extra shells and shooting stars fill the intervals between clears. |
| [Perfect clear](synthwave-sunset-captures/dec-perfect.jpg) | A double gold flower on the wheel, a waterfall of sparks along the pier and willow shells on both sides crown the clear. |
| [Game over](synthwave-sunset-captures/dec-closing.jpg) | The marquee fades and lanterns lift from the deck. Chain state clears and the lights recover for the next game. |

![Four-line perfect clear staged over a live solo stack](synthwave-sunset-captures/dec-solo-show.jpg)

For the solo captures, the stack was built with game inputs. The theme clock was held for framing. The finale above and the [combined twist, back-to-back and combo check](synthwave-sunset-captures/dec-combo.jpg) used staged effects over a live stack to check visibility. The remaining blocks and score in those shots are deliberate. Game over was also reached in play.

[WebGL2 finale without the board](synthwave-sunset-captures/dec-fireworks.jpg) · [Minimal portrait preview at 390 × 844](synthwave-sunset-captures/dec-portrait.jpg) · Earlier framing studies [at sunset](synthwave-sunset-captures/dec-study.jpg) and [during the night show](synthwave-sunset-captures/dec-night-show.jpg)

## Verification and limits

- Used the [playground effect](../src/playground/effects/synthwave-sunset.effect.js) in Chrome, then checked the live solo game. WebGPU and WebGL2 previews produced no shader validation errors. The portrait check used an emulated viewport.
- The 128 × 128 periodic foam pattern is reused. Minimal quality skips the mirror pass. Fireworks share a bounded pool. When idle, one collapsed instance keeps the draw warm. Reactions respect pause, local event routing and the game's motion and flash settings.
- A warm 10-second WebGPU sample on NVIDIA Blackwell at 1440 × 810, DPR 1, High, capped at 30 fps recorded 299 frames. Median frame interval was 33.3 ms and the 95th percentile was 36.8 ms. CPU submission was 2.4 ms median and 4.3 ms at the 95th percentile. The four-line perfect clear submitted up to 6,200 instances and returned to one by the sixth one-second sample. Submitted counts include inactive slots.
- This measures one capped playground run. GPU timestamps, uncapped throughput, physical phones and integrated GPUs were outside the sample.
- 425 tests passed across 13 targeted suites covering the theme, shader budgets, assets, picker, lifecycle, motion, flashing, URL parameters and skill consistency. Type checking, lifecycle audit and dependency boundaries passed. Targeted lint reported 85 line-length warnings and zero errors.

For a reproducible view, run `npm run dev:playground` and open `/playground.html?effect=synthwave-sunset&maxFps=30&seed=42&hud=0&quality=High&t=12`. Wait for `window.__PLAYGROUND_READY__`. Add `&board=0` and change `t` to 184 or 460 for the two views above. For the performance scene add `&event=perfect&lines=4&hour=2&eventAge=2.26&profile=1` to the opening view, then release fixed time after warm-up.
