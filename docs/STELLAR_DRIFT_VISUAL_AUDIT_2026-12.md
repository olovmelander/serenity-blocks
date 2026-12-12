# Stellar Drift visual audit

12 December 2026 · [October design and November follow-up](STELLAR_DRIFT_VISUAL_OVERHAUL_2026-10.md) · [Solo screenshot](theme-screenshots/stellar-drift.png)

The first frame now shows the copper storm and the shadow of the giant crossing the rings. The second focal point is the ice moon and its much smaller cluster of blue stars. Keeping these on opposite sides leaves the centre for the game.

| Before, 18 seconds | After, 18 seconds |
| --- | --- |
| ![Earlier cloud bands, rings and sky](stellar-drift-captures/december/before.webp) | ![Storm, pale moon, banded shadow and dust lanes](stellar-drift-captures/december/opening.webp) |

## What changed

I reviewed the opening picture, timed events, quality tiers and the solo board before changing the materials. The long lens, inclined rings, moving light, time and level palette, inner moon transit, foreground parallax and delayed perfect-clear signal were worth keeping.

| Area | Weakness in the earlier picture | Revision |
| --- | --- | --- |
| Giant | Most of the opening face was a series of nearly straight ochre bands. The best storm could be out of sight. | Move the first vortex onto the lit face. Give the major storms distinct latitudes, shapes, drift and smaller companions. Wind the eye separately from its broken white wall. Raise fine cloud relief in the brighter belts. |
| Rings | Similar beige tones flattened the separate divisions. The contact between the shadow and the ice was hard to read. | Separate warm, dusty inner rings from blue-white outer ice. Keep the gaps, bring out grooves and spokes, and let glints travel over lit facets. |
| Mutual shadows | The width of the shadow edge varied poorly with angle. The near arc could hide the shadow on the planet for long stretches. | Use the apparent solar radius and pixel footprint for the penumbra. Filter the same radial density map along the sun ray to darken the clouds. Vary the sun's elevation between 20° and 33°. In the giant's shadow retain reflected light and a warm fringe. |
| Cracked moon | Long, smooth brown arcs looked painted on. The plume nearly disappeared off axis. | Cut darker interrupted faults between paired bright ridges, deepen blue ice and expose luminous veins as pressure rises. Measure the jet in the view ray's perpendicular plane so the plume starts at the limb. |
| Small pale moon | The grey variant of the rocky map lost its relief as it crossed a bright ring. | Strengthen crater relief, reflected light and the thin lit edge. Preserve its orbit, occultations and separate shadows on cloud and ice. |
| Orange world | A small flat disc could disappear under a passing asteroid. Both distant worlds stayed in the same arrangement. | Enlarge the disc, separate orange highlands, basalt and polar frost, and give it a warm atmospheric edge. Offset the two bodies on independent slow arcs. Shift the orange world's landscape position away from the busiest foreground path. |
| Rocks and scale | Soft ice clumps and rounded rock silhouettes looked alike. The small chips often vanished in shadow. | Use Blender MCP to cut facets into the rubble and a tilted fault into the cratered rock. Keep the other four designs and the three mesh budgets. Add cool edge transmission, frost on exposed faces, light on tiny shards and a diagonal pass between the moons. |
| Nebula and stars | Broad marbling and even pinpricks offered few cues for distance. Bright stars showed coloured fringes. | Add dust lanes, illuminated turbulent edges and a far cluster with five bright stars. Vary star size, colour and scintillation. Let the dust absorb distant lights and reduce lens separation. |
| Playfield | The dark Z and L pieces merged into the well. Bright rings could show through behind the spawn area. The generic queue and score panel shared little with the sky. | Use azure, violet and ice for Z, J and L, keep the four familiar warm and teal colours, and use the same palette in the playground. Limit scene light and bloom under the board. Give the normal solo well an ice rim, a warm queue highlight and a slate score panel. Leave danger and special board styles in charge. |

## A changing sky

![Six undisturbed frames through the first seven minutes](stellar-drift-captures/december/clock.webp)

The existing six-colour cycle advances one step every 90 seconds. Levels ease the picture ahead. The cloud flow now crosses its two samples in 106 seconds. The ice plume, two nebula regions, star cluster, small moons and passing rocks move on different clocks. The long rotation of the giant and the intermittent northern storm continue underneath. A fixed-time preview restores a comet already in flight and clears a previous game-over nightfall.

## The board plays the scene

![Locks, hard drops, clears, twists, back-to-backs and cascades](stellar-drift-captures/december/clears.webp)

| Trigger | Visual cue |
| --- | --- |
| Lock | A single high arc carries the piece colour to a particular ringlet. A ripple spreads and shears along the orbit. |
| Hard drop | A lower, forked trail lands with two fans of ice. |
| One line | A bright head writes the cleared latitude and a single front runs out through the ice. |
| Two lines | The second track starts at the opposite limb. The two heads pass one another. |
| Three lines | The outer tracks launch together. A delayed paler streak runs between them and a meteor follows. |
| Four lines | A train of coloured fragments hits the clouds. Splinters, a shell of light, a row of fading scars and the moon's full vent follow. |
| Twist | A cyclone winds up on the visible face with two arms in the rings. A zero-line spin makes a softer cyclone without a false line cue. A clearing twist adds the actual row trails. |
| Back-to-back | Two knotted strands, gold and the clear colour, wind around the outer ring. A streak feeds the light already there. |
| Cascade | A delayed scalloped wave returns from the outer edge. Shafts of light spread from the star cluster with cascade depth. This uses a separate signal from a consecutive-clear chain. |

![Chain thresholds, chain release, comet, level change, perfect clear and game over](stellar-drift-captures/december/chains.webp)

| Trigger | Visual cue |
| --- | --- |
| Chain of three | Two arcs race around the rings from the side facing the camera. |
| Chain of five | Secondary sweeps and curved fans of ice rise beyond the ring edge. |
| Chain of eight | Torn waves spread through the outer haze, carrying the piece colour across the sky. |
| Chain break after four or more | One broad, slow release travels outward as the moon vents and the hum subsides. |
| Level up | The hour changes and a comet develops split blue ion trails and a sharper glint. A passing ambient comet can take up the cue without restarting. |
| Perfect clear | The rings go gold, the sun passes behind the giant, arcs and streamers rise from its rim, then sunlight breaks through at one point. The delayed reward adds this to the preceding clear. |
| Game over | Night falls across the system. Storm embers persist in the cloud while the field recedes. |

[Full clearing twist](stellar-drift-captures/december/twist.webp) · [Sun emerging from eclipse](stellar-drift-captures/december/eclipse.webp)

## Readability in the game

The run below used keyboard input. The world counted 13 locks and three clears. The score panel recorded four lines including a double.

![Keyboard run showing the response to real play](stellar-drift-captures/december/direct.webp)

For the next comparison I triggered a quad and a separate, delayed perfect clear on the live solo board. The stack and score stay in place to make spill light easy to see.

![Same board under normal light, quad impacts, totality and returning sun](stellar-drift-captures/december/in-play.webp)

## Verification and limits

- Captured one isolated Stellar Drift effect at a time in Chrome on Windows. The shared Chrome DevTools MCP profile was in use, so the repository's isolated DevTools capture script checked playground readiness, screenshots and browser messages. WebGPU and WebGL 2 rendered without validation errors or TSL warnings.
- Checked the Minimal tier, Ultra, a [390 × 844 portrait viewport](stellar-drift-captures/december/portrait.webp), the live solo board, and reduced motion. A simulated viewport cannot establish physical phone performance.
- Reduced motion cuts camera kicks and the eclipse sweep and retires a running eclipse and chain halo. Reduce Flashing also suppresses the delayed return strokes of cloud lightning, including a bolt already in flight.
- The eight scene parts and the bounded effect pools remain. Mesh limits per design stay at 1,100, 340 and 76 triangles. The additional cloud and nebula detail is tiered. The High space fragment source measured 99,132 WGSL and 96,964 GLSL characters in the offline builder, below the shader gate.
- Exercised the animated High demo at 1280 × 720 with the 30 fps cap and timestamp queries. This was a continuity check on a shared machine. No uncapped comparison or low-end hardware benchmark was made.
- The final keyboard session logged Chrome's Windows adapter preference warning. An earlier staged run logged a cache error for the menu's forest music. It did not recur in the keyboard session.

![WebGL, Minimal, reduced motion and eclipse checks](stellar-drift-captures/december/fallback.webp)

## Reproducing the pictures

Run `npm run dev:playground` and open `/playground.html?effect=stellar-drift&hud=0&maxFps=30&t=18`. For the ambient sequence set `t` to 18, 108, 184, 287, 348 or 420. Append `&forceWebGL=1` for fallback. Remove `t` and add `&demo=1` for a moving sequence.

| Picture | Parameters after the effect name |
| --- | --- |
| Clear sizes | `t=32&event=clear&lines=3&eventAge=1.1` with lines from 1 to 4 |
| Cascade | `t=32&event=cascade&cascade=4&eventAge=1.08` |
| Chain thresholds | `t=32&event=clear&combo=5&eventAge=0.94` with combo 3, 5 or 8 |
| Release | `t=68&event=break&combo=7&eventAge=1.7` |
| Red twist | `t=200&event=twist&lines=3&color=ff6b4a&eventAge=0.86` |
| Eclipse | `t=18&event=perfect&eventAge=4.97` or age 2.8 for totality |
| Menu icon | `t=18&quality=Ultra&icon=1&iconFov=42&iconYaw=-0.05&combo=3&locks=6&parts=space,motes` |

The icon uses a 1080 × 1080 capture, cropped at (11, 81) to 918 × 918 and reduced to a 512 px disc. Omitting foreground rocks keeps the storm readable at menu size. The PNG master, AVIF companion, icon manifest and Odyssey passage palette are in sync.

The verification run covered 270 theme tests and 314 shared tests. The eight additions cover moon motion and seeking, ambient and level comets, reduced motion during totality, opposing jet directions, missing row positions, hard drop trails, cascade and chain release signals, and lightning under Reduce Flashing. Type checking, ESLint on the changed JavaScript, the lifecycle audit, dependency boundaries and the palette check passed.
