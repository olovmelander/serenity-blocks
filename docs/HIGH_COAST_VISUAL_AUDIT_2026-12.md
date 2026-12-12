# High Coast visual audit · December 2026

[Open the 30-view gallery](high-coast-overhaul/december/index.html) · [Original view](high-coast-overhaul/december/original.jpg) · [New view](high-coast-overhaul/december/golden.jpg) · [Original design notes](HIGH_COAST_VISUAL_OVERHAUL_2026-10.md)

The strongest part of High Coast was the view from under the old pine. The trunk frames the red cliffs, the channel leads past the village, and the low sun catches the water on the far side of the board. The Scots pine, island contours, layers of distant forest, white-trimmed buildings and long midsummer light were worth keeping. The first gallery frame compares the same moment ten seconds in. Drag the divider across the sign, the ground under the tree and the sun's reflection.

## The view from the lookout

| Area | What was weak | What changed |
| --- | --- | --- |
| Pine and framing | Little of the crown was visible. The bark shifted abruptly from grey to orange and its dark grooves formed strong stripes. | A shallower landscape camera angle includes more sky and needles. Softer relief, a gradual copper tint up the trunk and light through the needles preserve the branching silhouette. |
| [Trail sign](high-coast-overhaul/december/sign.jpg) | The shaded lettering was difficult to read at playing distance. | Larger boards and brighter paint bring out both **HÖGA KUSTEN** and **VÄRLDSARV**. Grain follows each plank, with knots and brass pins for the close view. |
| Granite and heather | Flat patches of colour stood in for all the low vegetation. Speckling on the rock competed with the sign. | Flowering stems and bent grass grow from the actual relief, with softer mineral flecks and patches of lichen between them. The stems bend in gusts while their roots stay put. Minimal quality keeps the mineral and lichen pattern with two filtered samples. |
| Cliff and islands | Repeated ledges read as masonry. Several tree lines merged in the same haze. | Stronger red granite, vertical staining and irregular ledges break up the cliff. Light catches the crowns. Moving haze changes the separation between successive headlands. |
| Sea and sun | Long stretches of water looked flat. The low sun could leave a solid strip of white. | Ripples at different scales and angle-dependent reflections break up the light path. The disc has a softer edge and the lighthouse also leaves a broken trail on the sea. |
| Boats and birds | Some sails folded over themselves. Rolling boats tilted their wakes. Gulls looked angular even at a distance. | Curved sails and spinnakers fill with the wind, the boats heel independently above level wakes, and mast lights pick out the upper sails at night. Gulls bank and lead each wingbeat at the wrist. |
| [Village](high-coast-overhaul/december/village.jpg) | The red cottages disappeared in shade and the windows lit too uniformly. | Warmer Falu red carries into shadow. Windows light at different thresholds around sunset. The gabled porches, boathouses, rowing boats and jetty remain. |
| Sky, colour and time | The six lighting states were attractive, but returning to the same hour often meant returning to the same sky. | Cloud banks, sea fog, wind and distant rain evolve independently of the ten-minute day. Cooler shade offsets the warm sun. At night, stars show through gaps in silvery clouds above a strip of pink on the horizon. |
| Board and HUD | Glare could compete with the queue and score, especially during bright awards. | The measured board and HUD regions receive less glare and bloom. Refined piece edges keep the seven colours distinct. The solo well uses a blue-green edge with warm HUD accents, scoped to High Coast and respecting alternate styles and danger feedback. |

[Sunset](high-coast-overhaul/december/sunset.jpg) · [Light night](high-coast-overhaul/december/night.jpg) · [First light](high-coast-overhaul/december/dawn.jpg) · [Morning](high-coast-overhaul/december/morning.jpg) · [Afternoon](high-coast-overhaul/december/noon.jpg) · [Offshore rain](high-coast-overhaul/december/weather.jpg)

In `high-coast-core.js`, `weatherAt` combines periods of 73 and 137 seconds for the offshore front, 67 and 173 for fog, and 47 and 97 for the sea breeze. The weather changes between successive visits to the same hour. Sampling the clock directly keeps a seek or a restored session reproducible. The existing nine-metre limit on uplift keeps water in the channel during long chains.

## How play changes the scene

Several rewards used similar pale rings. A spin was hard to distinguish from a twist clear, a level change lacked a visual cue and the end of a chain could leave its glow hanging. Small events now give local feedback on the water. Larger ones can reach the horizon and sky. Each row links to a captured frame.

| Event | Visual response |
| --- | --- |
| [Lock](high-coast-overhaul/december/lock.jpg) | A glint follows a water ring as a gust carries the piece colour into a sail. |
| [Hard drop](high-coast-overhaul/december/drop.jpg) | Two ripples surround a crown of spray. Falling droplets and mist show the force of the drop. |
| [Single](high-coast-overhaul/december/clear1.jpg) | One short skip beside the playfield. |
| [Double](high-coast-overhaul/december/clear2.jpg) | A second skip answers from the opposite side. |
| [Triple](high-coast-overhaul/december/clear3.jpg) | Three overlapping arcs on either side take their colours from the cleared rows. |
| [Cascade](high-coast-overhaul/december/cascade.jpg) | A staggered run of diminishing skips travels down the channel as the shore rises. |
| [Spin without a clear](high-coast-overhaul/december/spin.jpg) | A broad spiral turns low over the water and the boats tack. |
| [Twist clear](high-coast-overhaul/december/twist.jpg) | Three strands of spray climb out of the whirl as the boats change tack. |
| [Four lines](high-coast-overhaul/december/quad.jpg) | A fan of golden rays opens above the islands. A wave reaches both shores, lifting spray and gulls, followed by a gust through the pine. |
| [Back to back](high-coast-overhaul/december/b2b.jpg) | A split lighthouse beam sweeps the haze and its signal shines down the channel. |
| [Combo](high-coast-overhaul/december/aurora.jpg) | Wind and colour build with the chain. Moving green and violet curtains reflect between the islands. |
| [Chain release](high-coast-overhaul/december/release.jpg) | The curtains fade while a curved turquoise swell rolls in from the open sea. |
| [Level up](high-coast-overhaul/december/level.jpg) | The day advances in time-lapse. A light pillar and sun dogs follow the shifting sun. |
| [Perfect clear](high-coast-overhaul/december/perfect.jpg) | A double rainbow with reversed colours in the outer bow reflects in spreading calm. The beacon and fish respond. Other sky awards dim so the bows remain the focus. |
| [Game over](high-coast-overhaul/december/over.jpg) | Award lights recede as the bay settles into dusk and windows come on. A new session blends back into daylight. |

Fast play also builds heat across events. Wind, sails and gulls respond first. At peak intensity the clouds burn rose and copper, haze thins and wet rock catches the light. The scene eases back to its current hour as play slows.

The aurora and double rainbow are stylised rewards. They can appear outside their usual weather conditions. Gameplay rules, scoring and timings are unchanged.

## Geometry, rendering and performance

[Blender source](../scripts/blender/high_coast/life.py) · [Asset notes and rebuild commands](../src/themes/high-coast/assets/ATTRIBUTION.md) · [Sky and reflection shader](../src/themes/high-coast/high-coast-halo.js)

Blender MCP produced a 203-triangle gull with a shaped body, primary feathers, tail and beak, and a 520-triangle clump of grass and flowering heather. The two indexed meshes share an 18 KB file. The game instances the geometry and animates the wings and stems in the vertex shader.

One depth-tested draw places the sky effects behind the headlands and a rippled reflection on the water. Both surfaces collapse to zero area at rest. The draw needs no new render target or post-processing pass. Particle pools are bounded, water placement work is spread across frames and the sky effects follow the reduced-motion and flash settings.

In the playground, holding a frame used to replay the entire lead-up on every draw. The playground now reuses the settled state until a change requires a replay. With six locks, a six-link combo, a back-to-back level of three and a quad at age 1.2 s, median CPU time fell from 20.0 to 1.4 ms. This improvement applies specifically to still-frame review.

| High quality, WebGPU, 1600 × 900 | CPU median / p95 | GPU median / p95 | Frame interval median / p95 |
| --- | --- | --- | --- |
| Animated demo | 1.50 / 2.40 ms | 1.14 / 1.25 ms | 33.30 / 34.30 ms |
| Held quad after replay caching | 1.40 / 2.20 ms | 1.13 / 1.30 ms | 33.30 / 33.80 ms |

Both runs used headless Chrome on NVIDIA Blackwell with a **30 FPS cap**, 752 CPU samples, 751 frame intervals and 25 GPU timestamp samples per run. These figures describe the isolated theme on this machine. Full-game frame rates, uncapped performance and physical mobile devices remain unmeasured.

## Verification

- Reviewed 25 playground scenarios on WebGPU and the same 25 on forced WebGL2 using Chrome DevTools MCP. Captures waited for the playground, assets and at least seven settled frames. No warnings, errors or assertions appeared in those console checks. Also checked overlapping rewards, [Minimal quality](high-coast-overhaul/december/minimal.jpg), [reduced motion](high-coast-overhaul/december/quiet.jpg) and a [390 × 844 emulated portrait viewport](high-coast-overhaul/december/phone.jpg).
- Checked a [live solo board after four keyboard hard drops](high-coast-overhaul/december/solo-stack.jpg). To compare the same stack, triggered the [quad](high-coast-overhaul/december/solo-quad.jpg) and [perfect-clear](high-coast-overhaul/december/solo-perfect.jpg) visuals directly. These two captures check readability. The underlying board did not earn those rewards. The live game reported a Chrome warning about GPU power preference on Windows.
- 506 tests passed across 23 suites, including weather, asset geometry, reaction timing, reduced motion, session restore, playground replay, resize and shader generation. The shader checks enforce the 48 KiB stage budget for WGSL and GLSL. Browser captures also exercised shader compilation on both backends.
- The theme lifecycle and dependency boundary checks passed. Vite bundled the 35 High Coast modules in memory with shared game imports external. The full game distribution was not built.
- Checked all 30 gallery entries and the original comparison image, including desktop and narrow layouts.

### Reproduce a view

Run `npm run dev:playground` and open [High Coast at ten seconds](http://localhost:5173/playground.html?effect=high-coast&maxFps=30&hud=0&t=10). For a moving scene use the [live demo](http://localhost:5173/playground.html?effect=high-coast&maxFps=30&hud=0&demo=1). In the following table, replace the `t=10` part of the still URL with the chosen settings.

| View | Settings |
| --- | --- |
| Offshore rain | `t=181&hour=0` |
| Sign and heather | `t=10&look=-4.2,147.98,-12.6,12` |
| Village | `t=400&hour=5&look=178,10,-512,9` |
| Cascade | `t=10&event=cascade&eventAge=0.86` |
| Night beacon | `t=10&event=b2b&hour=2&eventAge=1.15` |
| Northern lights | `t=10&hour=2&combo=7` |
| Quad under load | `t=10&event=quad&combo=6&eventAge=1.2&b2b=3&locks=6` |
| Double rainbow | `t=10&event=perfect&eventAge=2.7` |

Append `&forceWebGL=1`, `&reduce=1` or `&quality=Minimal` to check the fallback renderer, motion setting or lowest quality tier.
