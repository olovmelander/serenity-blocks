# Ocean • The silver shoal

December 2026 · [Ocean source](../src/themes/ocean/) · [Playground](../src/playground/effects/ocean.effect.js)

## Visual audit

I compared the canyon at rest, in a clear, during a whale pass and at night. The strongest existing work was the composition. Two banks of coral leave a channel for fish, a board and moving sunlight. The caustic texture already tied the surface to the sand, the reef remembered the colours of played pieces, and the large animals had individual routes, bodies and swimming motion. Those systems remain in place.

| Surface | What was getting in the way | Changes |
| --- | --- | --- |
| Great shoal | Most clears stretched the same narrow loop. Fish reflected together in a pale sheet. A reversed local basis exposed inside faces, and multiplying the clock by the current excitement could jump a tail forward during a late clear. | Corrected the local frame, integrated the tail clock and gave the school a moving 3D cross section. Dark backs, silver flanks, forked tails and a travelling bank carry highlights across the group. Near passes come down to the eye. |
| Whale and calf | Their silhouettes overlapped against the surface. The shoal could pass through the bodies. | Lowered and delayed the calf, added a weave, modelled light reflected from the floor and picked out the throat folds. The fish open around the actual routes of the pair. |
| Manta and dolphins | The ray could read as a dark edge. The pod crossed too close to the bright surface. | Banked the rays, changed the wing stroke, brought out the underside and markings, and lowered the pod into open water. |
| Clownfish and neighbours | A shared spindle made the species difficult to distinguish. Bars were even, with little facial definition. | Baked an original [Blender loft](../scripts/blender/ocean_reef_fish.py) with five fin webs. Added eye detail, flexing pectorals, different proportions and ink-edged saddles. Two pairs forage beside the near anemones and dart to shelter. |
| Jellyfish | A single glowing ring dominated the bell and the trailing parts could separate during a pulse. | Added four internal rings, radial veins, scalloped skirts, longer trailing strands and a lift timed to the contraction. |
| Kelp, grass and sand | Blades repeated their angles and the grass looked very bright against the ground. | Curled individual leaves, varied their length and heading and sent a ripple through the grass. Darker roots, warm sand, troughs and fine grains ground the vegetation. |
| Coral garden | The finger clusters ended abruptly. Tables had hard rims, fans read as flat strokes and tubes looked uniform. Brain patterns flattened under repeated events. | Added side buds, lobed plates, forked fan veins, porous curved sponges with flared lips, and ridges and grooves on the brains. Compressed accumulated light on the reef to keep those surfaces visible. |
| Water and daylight | The grey veil compressed depth. Strong rays could wash over the whale and the top of the vortex. | Deepened noon water, broke up glints on the rippled ceiling and moved the refracted sun across the existing shadowed volume. The final pass reduced the main ray gain from 0.26 to 0.205, the strand multiplier from 2.35 to 2.16 and the event crown gain from 0.05 to 0.043. |
| Bubbles and specks | Even rings and a steady drift made the water feel detached from the action. | Added a curved sky reflection, a cool lower rim and an off-centre highlight. Plankton lights up in a moving shell around the vortex. |
| Playfield | The violet well competed with the reef, and the brightest events showed through the board and score panel. | Calmed bloom and highlights inside the measured card and HUD rectangles. Spaced out the piece colours, retained solid shapes, and gave the solo well, queue and score panel a teal and warm-gold treatment. The CSS excludes danger, Still Air, Stillfall, Odyssey and Infinity. |

## How the movement works

[The course](../src/themes/ocean/ocean-school.js) samples 73 sections of the school. Each holds a centre, bank, smoothed direction, flash phase and two transverse axes with split and scatter weights. Along the course the mass breathes, narrows, dives and bends. Each new approach draws a direction, depth, pitch, offset and turn from the session seed. Repeated doubles during one run preserve its speed. The six hours of light, six sea states, passing clouds, visitors and the pace of play vary independently.

[The vertex shader](../src/themes/ocean/ocean-fauna.js) places each fish between two sections. Every fish keeps its own neighbours, radial offset, size and beat phase. Up to three live body capsules, including the mother and calf, divert the local heading. The whole school returns to its moving route as the pass ends. This is a choreographed volume with local avoidance. It does not solve all pairwise fish collisions.

| Quality | Minimal | Low | Medium | High | Ultra | Extreme |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fish | 480 | 840 | 1,650 | 3,100 | 4,200 | 5,600 |

The shoal uses one instanced mesh with 51 triangles per fish. The CPU samples the same number of sections on every tier. [Plankton wakes](../src/themes/ocean/ocean-wakes.js) share one bounded instanced mesh with 24 to 60 slots. They reuse the earliest ending slot, contract to one dormant instance at rest and add no post pass. The lower tiers use simpler coral rims and branches. The flash preference attenuates silver glints and wake light. Reduced motion also slows swimming, damps steering and suppresses camera movement.

## All 16 Serenity effects

The old escalation relied heavily on adding more bubbles, currents and brightness. It was particularly hard to tell the three cascade lengths apart. The new response follows line count, cascade depth, lock spacing, true combo, special clear flags and the existing heat model. The same inputs work during ordinary play. The preview [replays the tray’s own steps](../src/playground/ocean-replay.js) through OceanDirector and flushes once per timestamp.

| Event | Tray ID | Signature |
| --- | --- | --- |
| Piece lock | `lock` | A pearl leaves the card on the piece’s side, bows down to a colony and leaves its colour there. |
| Hard drop | `hard-drop` | The impact throws out a low ring of bubbles and two climbing curls. A startle moves through the school, then the lanes fill in. |
| Single | `single` | A low mint crest crosses the sand, grazing the grass and releasing held colour. |
| Double | `double` | Two blue wakes lead a run across the canyon. On a near approach the head dives to eye level and the flank flashes past the viewer. |
| Triple | `triple` | Three staggered gold arcs lead the dolphin pod. The shoal splits above and below their path. |
| Quad | `quad` | After a hush, the shoal winds up through the light in widening coils. Three wakes cross the turn and a whale answers. |
| Cascade ×3 | `cascade-3` | Each new wave lifts a higher mint arch as the school forks into two streams. |
| Cascade ×6 | `cascade-6` | Opposing blue and rose spirals rise over the shoulders while the fish tighten into a rolling ball. |
| Cascade ×10 | `cascade-10` | Four tapering wakes descend from the surface. The ball opens into a low whirlpool over the sand. |
| Combo | `combo` | Coloured rings climb alternating banks. As the chain grows, a turtle, rays and whales arrive. |
| Back-to-back | `b2b` | The second clear sends two opposing spiral echoes through the vortex, parting the middle lanes. |
| Twist | `twist` | Three pink and blue curls tighten on a bait ball off to one side. Bubbles wind up from the landing. |
| Perfect clear | `perfect-clear` | Seven coloured arches open over the reef, the caustics split into a spectrum and three mantas follow. |
| Level up | `level-up` | Nine rows of light climb toward the swell while the tide advances the hour and lifts the shoal. |
| Rush | `rush` | Fast successive hard drops throw alternating jets up the canyon walls. Smaller bubble bursts leave room for the final Quad. |
| Fever | `fever` | The chain stretches coloured wakes across the current. A sustained vortex carries the cascade into a prismatic finale. |

## Replaying a frame

Start `npm run dev:playground` and open one view at a time. The following links use High and a 30 fps cap. Wait for `window.__PLAYGROUND_READY__` before capturing.

- [Vortex in motion](http://127.0.0.1:5173/playground.html?effect=ocean&maxFps=30&event=tray-quad&eventAt=1.5&hud=0)
- [Close run at eye level](http://127.0.0.1:5173/playground.html?effect=ocean&maxFps=30&t=20&event=tray-double&eventAge=2.55&visitSeed=5&hour=0&hud=0)
- [Whale and calf](http://127.0.0.1:5173/playground.html?effect=ocean&maxFps=30&t=20&pass=whale&passAge=16&visits=0&hud=0)
- [Fever behind the board](http://127.0.0.1:5173/playground.html?effect=ocean&maxFps=30&t=20&event=tray-fever&eventAge=9.85&board=1&hud=0)
- [WebGL2 with reduced motion](http://127.0.0.1:5173/playground.html?effect=ocean&maxFps=30&t=20&event=tray-perfect-clear&eventAge=3&reduce=1&forceWebGL=1&hour=3&hud=0)

For another effect use `event=tray-` followed by its ID. With a fixed time, `eventAge` is measured in seconds from the first step of the script. Use `eventAt` for live playback or to seek through a sequence. Change `visitSeed` to see another approach.

## Verification scope

The local review uses captured WebGPU and WebGL2 frames, including a 390 × 844 viewport, Minimal content, reduced motion and a single-player game with the real queue and ledger. Two live, capped Extreme runs of Fever at 1600 × 900 on an NVIDIA laptop GPU reached the final vortex with 5,600 instances. This checks the busy sequence on that machine. There was no uncapped test or low-end hardware benchmark.

The [school tests](../tests/unit/ocean-school.test.js) check volume, bank, recovery, direction, both whale bodies, wake capacity, clock continuity and all 16 scripts. [Mesh tests](../tests/unit/ocean-meshes.test.js) check winding, normals and triangle ceilings. [Shader tests](../tests/unit/ocean-shaders.test.js) build both WGSL and GLSL.
