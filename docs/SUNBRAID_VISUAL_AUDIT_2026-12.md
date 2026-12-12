# Sunbraid visual audit · December 2026

![The original view on the left and the new view on the right, both at 20 seconds](sunbraid-captures/comparison.jpg)

[Original frame](sunbraid-captures/before.jpg) · [Revised frame](sunbraid-captures/day.jpg) · [Live solo game](sunbraid-captures/solo.jpg) · [Portrait preview](sunbraid-captures/portrait.jpg)

## What changed

The strongest part of the original scene was the fan of cyan, gold and magenta shadows. A tower can hide just one sun and change the colour of the floor behind it. The revised composition keeps those fans in the foreground and leaves room to watch the three sources move.

| Area | Finding from the original captures | Revision |
| --- | --- | --- |
| Suns and camera | At 20 seconds a tall pillar hid the jade disc and cut into the coral one. At phone widths the queue could hide the cluster. | The taller ruins frame the orbit. A short foreground ruin throws a broad fan toward the eye. Each sun has a different size, a bright rim and a textured centre. In portrait the orbit opens sideways, with matching changes to the light and shadows. |
| Stone | The pale, stacked silhouettes repeated at similar heights. Little distinguished the two sides of the valley. | Deeper joints, sediment, streaks and interrupted brass inlays catch grazing light. A broken observatory stands on two piers opposite the suns. Its three nested rings turn with the braid. |
| Plain | The broad white middle distance flattened the ridges of the tiles. Water appeared without much visible rain. | Finer seams, more tonal variation between tiles, stronger mineral edges, rain and drifting grains. The water reflects the suns and a simplified stone rim between the piers. It leaves out the moving gears. |
| Distance and colour | The ridges and cloud banks almost disappeared into a uniformly pale horizon. Long stretches shared the same light. | Layered ridges, sunlit cloud edges, darker rain banks, moving ice cloud, changing haze, cool reflected light and a band of aurora. Blue hour can occur in an uninterrupted run. |
| Flight and movement | The distant rays did most of the work of birds. Their broad shadow spots stood out more than their markings. | Two flocks of fork-tailed swifts turn and fold their wings. Nearer gliders bank through the light with patterned opal wings. Their shadows are smaller. |
| Playfield | The old test overlay used blank rectangles. The solo score panel could obscure the new instrument. | The playground loads the solo well stylesheet with sample pieces. Sunbraid uses a dark well, a brass queue highlight and a pale green wall. The ledger aligns with the foot of the well on desktop. Portrait leaves more room above the queue without shrinking the well. Danger and special-mode styling retain priority. |

The braid takes 330 seconds per turn at rest. Each of seven weather states occupies 50 seconds, including its transition. The sky mixes colour changes over 119 and 173 seconds with a 238-second blue hour. The moon continues on its own path. Input changes the braid, the gliders' gathering, the air and the light. The clocks can overlap in different combinations.

[Rain](sunbraid-captures/shower.jpg) · [Wet blue hour](sunbraid-captures/twilight.jpg) · [Wind and twist](sunbraid-captures/twist.jpg) · [Portrait checks](sunbraid-captures/portraits.jpg)

## Event review

The original clears shared a similar pull on the suns. The largest events often shared the same white peak. Each reaction now has a recognisable shape, location or sequence. Small actions stay low. The longest display belongs to the perfect clear.

| Action | Visible response |
| --- | --- |
| Lock | A short pulse follows the cracks beside the landing column and throws up a few grains in the piece colour. |
| Hard drop | A wider pulse throws up a low dust ring and brighter, taller salt chips. |
| One, two or three lines | A travelling gold crescent, two crossing opal arcs or a three-lobed knot. Each cleared row sends its colours across the crust. |
| Four lines | The suns merge into a white star with a fine radial corona. The colour drains from the shadows and a moving front brings it back. |
| Twist with a clear | The braid turns and a tall illuminated helix crosses the dust column. The clear keeps its own mark. |
| Spin without a clear | A smaller warm vortex and an inward curl of blue light. |
| Combo and break | Spiral arms lengthen, the instrument brightens and gliders gather. On release the outer filament breaks into falling sparks. |
| Cascade | A widening spiral winds out from the cluster. Later waves increase its strength. |
| Back-to-back | Two opposing coral and blue comets cross the corona and linger through separation. |
| Level-up | A band climbs the stone. The near summits light before the distant ones and send shafts into the haze. |
| Perfect clear | Three staggered waves, a lifting cluster and a twelve-petal solar rose. Its engraved rim echoes the observatory. The marks outlast the white centre. |
| Game over and restart | The suns set into a dark, starry valley. The next run lifts a warm band through the returning colours. The morning preview now starts its sunset seven seconds before the restart. |

![A perfect clear in rain at 115 seconds](sunbraid-captures/rain-rose.jpg)

[Clear studies](sunbraid-captures/strokes.jpg) · [Back-to-back through sunrise](sunbraid-captures/after-hours.jpg) · [Perfect clear in the game](sunbraid-captures/solo-perfect.jpg) · [Final well preview](sunbraid-captures/perfect-solo-preview.jpg)

## Reproduction

Run `npm run dev:playground` and open [Sunbraid](http://localhost:5173/playground.html?effect=sunbraid&maxFps=30). Append a query below. Leave out `t` for live play. Use `board=1` for the solo well preview.

| View | Extra query |
| --- | --- |
| Day and wet evening | `&t=20` or `&t=102&weather=wet` |
| Rain and perfect clear | `&t=115&weather=rain&event=perfect&eventAge=3.62` |
| Wind and twist | `&t=310&weather=wind&event=twist&eventAge=1.35` |
| Break and cascade | `&t=20&event=break&combo=5` or `&t=20&event=cascade` |
| Tower lights | `&t=20&event=levelUp&eventAge=3.12` |
| Rain and live event sequence | `&demo=1&weather=rain&quality=High&profile=1&trackTimestamp=1` |

The [Blender generator](../scripts/blender/sunbraid_orrery.py) builds temporary meshes without altering the open scene. Regenerate from the project root with `blender --background --factory-startup --python scripts/blender/sunbraid_orrery.py -- --out src/themes/sunbraid`. It exports one indexed mesh with 6,244 triangles, 12,912 vertices and per-vertex finish and pivot data. The generator sorts triangles while retaining their winding so repeated builds produce identical files.

## Verification and limits

- Checked phase-locked frames, 18 event samples, a running solo game, 390 × 844 portrait, reduced motion, Minimal, High, WebGPU and WebGL2. The live game captures use real keyboard drops. The perfect clear was triggered through the game's event interface. The portrait captures use the playground preview.
- The combined High rain demo at 1280 × 720 on an RTX 5080 Laptop GPU ran with a 30 fps cap. Over 1,170 frame intervals, median frame spacing was 33.3 ms and the 95th percentile was 34.5 ms. Median CPU work was 2.1 ms. The playground reported 39 GPU timestamp samples with a 0.785 ms median. These are local observations from the theme harness. They do not measure uncapped game throughput or integrated GPU performance.
- One capture reported WebGPU device loss in a browser session that switched backends. The same wind and twist frame rendered cleanly in a fresh session. The subsequent combined demo and final captures reported no validation errors. The cause of the one loss remains unconfirmed.
- The solar marks and summit shafts use prebuilt geometry. Rain and grains share an instanced draw with a fixed maximum population. The tests build both shader backends and check stage budgets, scene lifetime, mesh validity, event continuity and framing. The focused run passed 512 tests across 17 files. Type checking, targeted ESLint, palette, dependency boundaries and theme lifecycle checks passed.
