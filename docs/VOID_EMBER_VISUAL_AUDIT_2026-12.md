# Void Ember visual audit · December 2026

The original composition made the planet the focal point and left room for the playfield. Its strongest idea was that a locking piece fed the planet and a clear released that energy. Both survive. The new scene makes the energy easier to trace, from the first impact to the last light in the debris belt.

![The new scene twenty seconds in](void-ember-captures/ember-2026-12.jpg)

## What the captures showed

| Area | Weakness in the original frames | Change |
| --- | --- | --- |
| Crust and seams | Wide, nearly black polygons alternated with smooth orange outlines. The bright centre looked flatter than the limb. | A moving mantle distorts the baked fault map. The surface now has branching channels, glowing shelves, pools and a cooler, rough lip. Mipmapped ash stays attached to the rotating sphere. |
| Plumes and glow | Several loops looked like identical wires. Bloom could fill the gaps between bright cracks. | Wind bends the strands and knots of plasma fall back toward the surface. The corona follows the actual view ray at the edge of the planet. Less glare covers the disc, with longer rays in the surrounding dust. |
| Rocks and scale | Two smooth lanes made the belt look solid. Small stones merged into the background. | Broken lanes drift past each other. Clusters of tumbling fragments have a hot edge and a cooler shadow. A cratered body, chipped splinter and ridged body were reshaped in Blender. Near and distant stones retain their original triangle budgets. |
| Distant bodies | The cracked companion was nearly black and the smaller crescent was easy to miss. | Surface relief, a cold rim, newly lit cracks and the moving shadow of the satellite reveal the shape and orbit of each body. |
| Arc, fragments and sky | The distant sweep faded into the purple haze. A passing comet could look like a single stroke. | Two pale filaments curve past the outer belt. Dark cavities break up the violet clouds. The starfield thickens along the stream, and fragments separate from the comet's bowed tail. |
| Time | Most of the slow changes were hard to notice over a short game. | The arc, clouds and wind change at different rates. A cool hemisphere crosses the face, plumes grow in squalls, and vigorous play brings back the heat. Distinct level palettes still ease into one another. |
| Playfield and UI | The rings showed through the empty board. The portrait card cut off part of the planet. Dark garbage and some piece colours were hard to separate. | The post pass limits light and glare behind the board and score. The portrait planet sits higher. Cooler pieces and ash are lighter, the red pieces are easier to distinguish and pulse and trails are softer. The picker icon and passage colours come from the new scene. |

## Event hierarchy

| Action | Visible response |
| --- | --- |
| Lock | One curved comet in the piece colour leaves a local ripple and a scar. |
| Hard drop | Three heads spread across different latitudes, with a splash of sparks at impact. |
| One line | A narrow red crescent ends in two bright tips. |
| Two lines | Opposing wings open around a second, cooler front. |
| Three lines | Three waves break into serrated tongues of plasma. |
| Four lines | A brief dimming gives way to twisting polar jets, four waves and a lingering shell. |
| Spin without a clear | A compact three-arm spiral winds close to the planet. |
| Twist clear | Longer arms open into space with a colder trailing filament. The direction alternates. |
| Cascade | Successive waves fan out and a blue comb crosses the belt. |
| Consecutive clears | Two hot bands climb the planet as the combo grows. They recede gradually when the chain breaks, releasing retained loops. |
| Back-to-back | Two gold lights chase each other around the rim as the inner and outer edges of the belt light up. |
| Perfect clear | A crown in the piece colours, bright points and long rays open over the flare. A delayed confirmation adds the crown once without repeating the jets. |
| Level up | A fan of meteors crosses the lit edge of the arc as the palette changes. |
| Game over and restart | Held loops escape, a final red wave passes and the planet cools to blue ash. A new run rekindles it. |

![A delayed crown behind the real board](void-ember-captures/crown-2026-12.jpg)

In this single-player check, keyboard input produced five hard drops, 15 comets and five splashes. I then sent a cascade, a back-to-back four, a delayed perfect-clear confirmation and a level event through the event bus. The board stayed populated for a contrast check. The score and stack in the picture belong to the five drops.

## Performance and verification

The updated materials use the existing passes and particle pools. The rock attributes share one interleaved buffer. The lighting loop skips dormant waves and bounds its work by the last active slot. At High the playground reported 539,023 triangles before and after, 13 render targets, 18 textures and an estimated 46.03 MiB of GPU resources after the changes, up from 46.02 MiB.

Matched playground captures in Chrome on Windows used WebGPU on an NVIDIA Blackwell adapter, 1600 × 900, a 30 fps cap and 11-second measurement windows. GPU timestamp medians below use 8–10 samples per condition. They measure rendering in the isolated theme.

| State | Original GPU time | Updated GPU time |
| --- | ---: | ---: |
| High at rest, 20 s | 0.431 ms | 0.452 ms |
| High perfect clear, age 1.55 s | 0.584 ms | 0.621 ms |
| Minimal at rest, 20 s | 0.132 ms | 0.153 ms |

A 35-second animated demo had a 0.538 ms median GPU time and one 408 ms frame interval during heavy system load. A second 40-second run recorded 1,199 frames, a 0.534 ms GPU median and 1.27 ms GPU 95th percentile. Frame intervals in that repeat were 33.3 ms at the median, 34.0 ms at the 95th percentile and 37 ms at the longest. The cause of the earlier stall is unconfirmed. These figures do not establish frame rates on integrated graphics or physical phones.

Checked the 15 event views on WebGPU and WebGL2, all six quality tiers across the capture set, a 390 × 844 CSS viewport, ultrawide framing and reduced motion. The event tests exercise live flash reduction, overlapping waves, session reset and combo cooldown. No renderer validation errors appeared. The real game reported Chrome's Windows warning about ignoring the adapter power preference. Local multiplayer and Odyssey play were outside the live capture set.

## Reproduce

Run `npm run dev:playground` and open one view at a time. Wait for `window.__PLAYGROUND_READY__ === true` before taking a frame.

- [Rest at 20 seconds](http://localhost:5173/playground.html?effect=void-ember&maxFps=30&hud=0&t=20). Set `t` to 67, 169 or 325 for other phases.
- [Gameplay demo](http://localhost:5173/playground.html?effect=void-ember&maxFps=30&hud=0&demo=1&board=1). The dark panels mark the board and HUD.
- [Peak of a perfect clear](http://localhost:5173/playground.html?effect=void-ember&maxFps=30&hud=0&t=20&event=perfect&eventAge=1.55). Use `event=crown` for the late confirmation alone.
- [A back-to-back clear on the fallback renderer](http://localhost:5173/playground.html?effect=void-ember&maxFps=30&hud=0&t=20&locks=4&event=b2b&eventAge=0.96&forceWebGL=1). Other isolated cues include `cascade` and `combo`.
- [Picker camera](http://localhost:5173/playground.html?effect=void-ember&maxFps=30&hud=0&t=20&quality=Ultra&icon=1&iconFov=22&locks=6&combo=1). The master uses an 860 px square capture inside a 512 px circular mask. The AVIF follows the repository's theme icon recipe.

The Blender source is [void_ember_stones.py](../scripts/blender/void_ember_stones.py). The exported models use 640 triangles for boulders, 100 for stones and 34 for gravel. The splinter has a shallow open chip because a deeper fork lost its surface normals at gravel resolution.
