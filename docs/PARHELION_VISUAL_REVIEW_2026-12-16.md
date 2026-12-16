# Parhelion visual review · 16 December 2026

The original composition already had a strong silhouette. A ragged, backlit Vigil Stone frames the board. Sixteen standing stones in two rows lead the eye toward a 22° halo. This pass keeps that geometry, the level and weather clocks, the seeded particle pools and the reaction director. The shipping theme mounts the same effect that the playground renders.

## What changed

| Surface | Audit finding | Change |
| --- | --- | --- |
| Halo and sun dogs | The ring lost its edge in the clouds. The two brightest points blended into a white band. | A red inner cut-off, a narrow gold caustic and a cool blue shoulder frame each core. Fine vertical light and a long lateral ray pick out each sun dog. Bloom rolls off as highlights accumulate. |
| Vigil Stone | Sparse pinpoints resembled the ice floating in front. Rigid snow shelves crossed the face. | A blue and violet star cloud moves behind the dark surface. Gold and silver inlay, lit facets, blue fractures and uneven drifts make the silhouette readable. Detail fades smoothly behind play. |
| Mountains and stone avenue | The ridges read as a folded sheet. The distant stones had little contact with the ice. | Two displaced meshes baked in Blender give the skyline a sharp crest and separate near and distant slopes. Warm light, drift and fog follow the peaks. The menhirs keep their distinct silhouettes and cast softening shadows. |
| Plain | Pale snow, thin shadows and little sense of reflected light. | Broken reflections track both sun dogs. Cold glaze, wind-cut ridges and deeper shadow separate ice from powder. The colour of the horizon meets the fog on the plain even during a twilight clear. |
| Air and time | The opening hold was nearly static. Airborne glints and stars looked alike. | Independent oscillations on the cloud clock change the colour of the sky before the hour moves. Drifting cirrus, turquoise folds at night, changing starlight and rotating six-ray ice glints layer over the existing five weather states. |
| Playfield and HUD | The score covered the right sun dog at 1366 × 768. Clear effects could wash across the queue. | The ordinary solo well has a dark navy fill, ice-blue queue, gold rim and opaque score panel. Wide layouts keep the score outside the ring. Narrow landscape layouts lower it. Portrait keeps the full board and crops the scenery. The piece palette, danger state, game rules and timings are unchanged. |

## Reaction timing

The smallest gestures stay local. Larger shapes share two camera-facing quads at the physical sun-dog directions. The figures have independent envelopes, and the strongest clear attenuates the earlier figures. The camera, particles, ground rings and light pulses continue to use the theme's reduced-motion, intensity and reduced-flashing controls.

| Trigger | Visual cue | Playground pulse and representative age |
| --- | --- | --- |
| Lock | One side of the inlay lights and a point steps around the halo | `lock` 0.19 s |
| Hard drop | A fan of frost at the landing side and a blue ring on the plain | `harddrop` 0.43 s, `drops` 0.20 s |
| Twelfth lock | A traveling ring wave and twelve gold jewels at each sun dog | `circle` 0.65 s |
| One line | A gold kite and pillar on the lock side | `single` 0.32 s |
| Two lines | Intersecting cyan orbits with traveling beads | `double` 0.36 s |
| Three lines | Three copper fans of light on either side | `triple` 0.45 s |
| Four lines | Two gold sunbursts at the meeting of the arcs, pillars and an ice wave | `quad` 1.07 s |
| Cascade | Outer pillars and a shower accumulate with depth | `cascade` 0.43 s |
| Twist | Violet spirals and a turning wheel of shafts | `twist` 0.47 s |
| Back-to-back | Blue and gold lanterns rise from stone to stone | `echo` 0.95 s |
| Combo and apex | Blue jewels around the sun dogs give way to double gold circles and turning eight-point stars | `parhelionCombo=8`, `apex` 0.80 s |
| Perfect clear | A hush, a new night sky, two sixfold crystals, prismatic rays and two expanding waves | `perfect` 1.15 s |
| Level up | A second gold arc, lit peaks and a sweep over the snow | `level` 1.30 s |
| Run end | Shadow climbs the halo and leaves a faint silver outline | `over` 3.30 s |
| Serenity tap | Local frost and a glint when the tap lands on the halo | `click` 0.23 s |

## Reproduce the review

Start `npm run dev:playground`. Use one Parhelion window with `maxFps=30`. Remove `t` for motion. Use `board=1` for the approximate board overlay. The real game's positioning comes from its live DOM measurements.

- [Perfect clear at dusk](http://localhost:5173/playground.html?effect=parhelion&maxFps=30&hud=0&t=8&parhelionHour=1.25&parhelionPulse=perfect&parhelionPulseAge=1.15)
- [Silver halo and crystal air](http://localhost:5173/playground.html?effect=parhelion&maxFps=30&hud=0&t=62&parhelionHour=1.5&parhelionAir=crystal)
- [Unmasked Vigil Stone](http://localhost:5173/playground.html?effect=parhelion&maxFps=30&hud=0&t=8&parhelionIcon=1)

The local review under `artifacts/parhelion-review-2026-12-16/` contains the slider, game captures, raw profiles and a silent motion study. The review files are local and git-ignored. The gallery pairs the prior revision and this pass at matching times, aspect ratios and event ages. Three new preview controls have only a current frame.

## Cost and verification

Blender MCP ran `scripts/blender/parhelion_range.py`. The two grids amount to 1,955,076 source triangles. Their lighting, depth and skyline are packed in a 2560 × 144 strip. A second 256 × 256 field supplies frost. The two maps share decoded bytes between visits and have separate disposable GPU handles. Regenerate with `blender -b --python scripts/blender/parhelion_range.py`. The picker disc uses the live square framing at High, `parhelionIcon=1&parhelionHour=0.93&t=15`.

The isolated playground ran three five-second samples per condition on headless Chrome WebGPU, NVIDIA Blackwell, 1920 × 1080 High, DPR 1, capped at 30 fps. Times are the ranges across the three runs, rounded to 0.1 ms.

| Scene | Median frame | 95th percentile frame | Median CPU |
| --- | --- | --- | --- |
| Rest at 8 s | 33.3 ms | 33.7–34.3 ms | 1.0–1.1 ms |
| Perfect clear at 1.15 s | 33.3–33.4 ms | 33.7–35.0 ms | 0.9–1.2 ms |

Both conditions used 25 draws, 25,543 triangles and 12 render targets. The earlier capture had 24 draws, 25,539 triangles and 12 targets. The additional geometry is four triangles. Estimated GPU memory rose from 31.3 to 33.3 MB. The measurements cover the effect in isolation. They do not establish an uncapped frame rate or performance on an integrated GPU or phone.

- Checked phase-locked WebGPU captures and console output, plus WebGL2 at Minimal and High. Checked the full game at 1366 × 768, 1440 × 810, 1024 × 768 and 390 × 844 in desktop Chrome. Placed pieces with keyboard input and sent a perfect-clear signal through the game event bus. The game reported an existing form-label issue and a Windows adapter preference warning. There were no WebGPU validation errors.
- Compiled the material graphs through both Three.js shader builders at all six tiers. Tests cover shader size and texture reads, icon and palette consistency, cue separation, timing, reset, seek, reduced motion and reduced flashing.
- Run `npx vitest run tests/unit/parhelion tests/unit/reduce-flashing.test.js tests/unit/theme-icon-runtime.test.js tests/unit/theme-icon-discs.test.js tests/unit/odyssey-passage-palettes.test.js` and `node scripts/bake-odyssey-passage-palettes.mjs --check` to repeat the focused checks.
