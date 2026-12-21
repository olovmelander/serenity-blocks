# Himalayan Peak • December 2026

## Visual audit

The original composition placed the main summit and lamp on the left and the pole on the right, leaving the centre for the well. Keep that framing, the hand-drawn wind horse, the five lighting states, the seven familiar piece colours and the existing snow, paper and wind responses. The pass needed a stronger sense of distance, finer motion up close and more immediately recognisable differences between gameplay events.

| Area | Weak point | Revision |
| --- | --- | --- |
| Summit and distant range | Near and far snow lost separation in low light. | Emphasise the lit ridge against blue shadow, warm the high distant snow and vary haze as the air changes. |
| Snowfield | The wind left little evidence on the surface between events. | Pick up the lips of drifts in grazing light and carry windblown snow across them. |
| Sky, clouds and stars | Long stretches at one level looked alike. | Give high cloud streaks, openings in the cloud deck and the light their own overlapping rhythms. Add an occasional meteor and a crescent visible in the darker sky. |
| Flags | The print lost definition as the cloth turned. | Reinforce the woodcut details and jewels, deepen the dyes and vary light through the folds. |
| Stupa and lamp | From playing distance the base, niche and spire blended together. | Add gilt ornament, petal details and warm spill from the flame against the cold stone. |
| Pole and cairn | A rigid silhouette made it difficult to read the wind here. | Break up the foot with smaller rocks and hang narrow moving ribbons from the pole. |
| Eagle | Repeated turns and block movement across the wingtip gave away the flight loop. | Rework the bill, eye, neck, feather layers and tail. Give seven primaries on each wing separate bones and vary flex, bank, lift, depth and approach direction. |
| Solo UI | The score panel felt disconnected from the pass. | Use the flag colours along the upper edge, warm gold type accents, cool well edges and brighter piece bevels. Leave danger and special-mode overrides in control. |

## Event choreography

The new light paths work with the existing gusts, rings, avalanche, row beams, papers, lamp and sky responses. Their shapes are measured outward from the live card, with a second exclusion for the HUD. A short lock flicker should leave the next move easy to see. The biggest effects have room to build over several seconds.

| Event | Visual cue |
| --- | --- |
| Lock / hard drop | A short piece-coloured curl / a low fan that grows with drop distance |
| Single / double | One icy stroke from the row / two crossing strands |
| Triple / quad | Three warm rays / a seven-ray fan on each side climbing to the sky |
| Spin / twist clear | A turning lilac loop / a staggered three-colour spiral |
| Cascade / back-to-back | Successive descending streams / paired gold and ice echoes |
| Combo / break | Rising ribbons in prayer-flag order / falling violet remnants |
| Perfect clear / delayed crown | A clear followed by two opening gold flowers and rising colours / the flowers on their own when confirmation arrives late |
| Level up / game over | A five-colour arch climbing inward / a single slow ember rising over the shrine |

## Reproducing the review

Open `playground.html?effect=himalayan-peak&maxFps=30&hud=0` on the local dev server. Append one of the following.

- `&seed=3187&t=10.5` shows the eagle banking between the flag lines. Remove the time to follow the route. Change the seed for a different flight.
- `&level=5&t=11.77` shows the darker sky. `&level=4&t=52` shows the cooler snow.
- `&board=1&t=22&event=levelUp&eventAge=1.03` shows the arch around the board.
- `&board=1&t=22&event=perfect&eventAge=1.72&forceWebGL=1` exercises the WebGL2 path.
- `&board=1&t=22&event=quad&eventAge=1.48&quality=Minimal&reduce=1` at 390 × 844 checks the narrow layout with reduced motion.

The Blender source is `scripts/blender/himalayan_eagle.py`. The shipped GLB has one skinned mesh, 14,448 triangles and 40 joints. Its wingbeat clip includes the tip bones. The runtime samples poses against the flight path and wind. Live routes vary, while seeded captures remain reproducible.

The trail layer uses one instanced draw with a fixed pool of 36 or 64 strokes. Reduced motion hides the strokes, suppresses the meteor and keeps the bird farther out. Reduced flashing scales the light. The focused tests cover distinct event shapes, overlapping clears, reset, deterministic weather, the rig and flight continuity, and shader generation for WebGPU and WebGL2.

In a local 1280 × 720 Chrome WebGPU preview on an NVIDIA Blackwell adapter, 552 samples with a 30 fps cap measured 1.1 ms median theme CPU work and 1.6 ms at the 95th percentile. These CPU figures cover one machine. The portrait review used a desktop viewport. A live solo run also registered two hard drops with the theme and eagle active.
