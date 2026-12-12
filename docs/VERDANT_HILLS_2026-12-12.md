# Verdant Hills · December 12, 2026

[Earlier work on the downs, flock and weather](VERDANT_HILLS_KITE_DAY_OVERHAUL_2026-10.md) · [Asset sources and rebuild steps](../src/themes/verdant-hills/assets/ATTRIBUTION.md)

The best parts of the existing scene were the oak's silhouette, the wind that connected the grass to the kites, and the way the day continued between events. The view at the start of a round hid much of that work. The comparison below uses the same seed, 16∶9 framing and twelve seconds of simulated time.

| Previous opening | New opening |
| --- | --- |
| ![Grey layers above the valley, with most of the bench and wall hidden](verdant-hills-kite-day/december/before-full.jpg) | ![Towering cumulus, the bench under the oak and a path to the gate](verdant-hills-kite-day/december/after.jpg) |
| **Long gold** | **Perfect-clear effect in single-player** |
| ![Warm shafts and rose shadows on the clouds](verdant-hills-kite-day/december/gold.jpg) | ![The active board with a rainbow, kites and sunlight behind it](verdant-hills-kite-day/december/in-game-perfect.jpg) |

## What changed in the view

| Area | Finding in the original view | Revision |
| --- | --- | --- |
| Composition | The swing seat disappeared into grass. The bench ran out of frame and the gate was hard to find behind the right shoulder of the hill. | Raised the landscape eye to 1.58 m, opened the vertical field to 49° and tilted the lens up slightly. Portrait turns toward the oak and river. Visibility tests use the same lenses, including the space required for parallax. |
| Old oak and swing | The shape of the bough was a strong frame. The bark read nearly black and the two thin ropes vanished against bright fields. | Kept the branching and wind animation. Warmed the lit bark, picked out the furrows and lichen, widened the hanging seat and added rope collars and stoppers. The original bough anchor still drives the swing. |
| Bench | Its pale planks resembled a low fence. | Added curved arms, pegs and an arched crown rail to the Blender model. Warm wood, lower grass under the seat and an open view of its legs separate it from the trunk. |
| Meadow | The grass was a nearly uniform yellow-green strip. Clear effects could turn the whole flower bed one colour. | Varied grass tips, roots and bent seed heads. Enlarged the daisies and buttercups and interspersed blue and scarlet flowers. The bloom wave leaves patches of white visible. |
| Hills, fields and trees | Similar green patches and an almost level horizon compressed the distances. | Added three overlapping ridges and more separation between mown, grazed and hedged fields. Kept seeded tree placement and the cheaper distant silhouettes. Rebuilt the land map with 783 tree shadows. |
| Water | The river read as a thin line. Reflections barely changed across the bend. | Broadened the channel, curved it into the tarn and included the bend's slope in both banks. Reflections vary with viewing angle and moving sunlight catches the surface. |
| Wall, gate and path | The hill hid the approach, and some stone sections stretched across the turn. | Reshaped the shoulder, moved the gate onto the visible path and divided long wall sections. The warm, worn path leads to the mill. The nearest tree clears the wall. |
| Windmill and flock | The mill blended into the sky and the grazing sheep looked like white dots. | Enlarged the tower and sails together, preserving their pivot. A red cap and sail bands make rotation visible. Enlarged ewes and lambs while retaining grazing, group movement and reactions. |
| Butterflies and birds | The nearest butterfly wings looked flat, particularly across the grass. | Shaped the wings with scalloped edges, dark margins and spots. Kept two close flights, banking and bounded gust movement. The wider flights and swallows carry motion into the distance. |
| Hot-air balloons and kites | Cloth lost its colour through haze. Some flights ended awkwardly at the edge of the wider view. | Enlarged envelopes, picked out seams and made burner light visible at dusk. Adjusted climbs and final approach so balloons leave the frame or settle, deflate and pack away. Each kite keeps its piece colour with a gold seam. |
| Board and UI | Bright scenery behind the queue competed with the next piece. | Deepened the green shade behind the well, queue and score, warmed the active preview and reduced piece glow and pulse. The CSS applies to the standard single-player well and yields to danger and special modes. |

## Clouds, lighting and time

The old sky repeated small, flat-bottomed clouds in parallel rows. From the board most of their shadows looked grey. The new view leaves clear blue gaps and puts the tallest, sunlit shoulders beyond the mill. Distant crests fade into cool haze while moving shadows cross the fields.

- **Distant clouds.** Blender integrated sunlight, ambient light and coverage through four procedural volumes. The resulting 3072 × 352 texture uses 325,086 bytes on disk. Two samples at different scales and speeds form the smaller horizon clouds and the taller banks. Wind shears their tops and a slowly changing height profile lets the lobes swell.
- **Near clouds.** The higher tiers retain the live volume march and its moving shadows. Rounded lobes break up the bases. Rays below the atmospheric fade skip the march. Minimal uses a moving veil over the same distant banks. If the optional texture fails, the local sky still draws.
- **Colour and motion.** The lighting rig colours both layers. The sun direction stays fixed for the baked shadows. Without a level change, each weather holds for 33.3 seconds and blends for 56.7 seconds. A full cycle lasts 10½ minutes. Level changes advance the weather and sustained play builds wind, warmth and moving pools of sunlight. Cloud drift, flights and meadow motion continue across the transitions.
- **Weather order.** Kite day, honey afternoon, storm light, after the rain, long gold, afterglow, morning mist. The storm breaks the cloud shadow with shafts, the rain clears to a double bow, twilight lights the mill, and the morning fog gathers in the hollows.

## How play reads against the landscape

The original reactions already connected the board to the wind. Several events shared a similar white curl and differed mostly in strength. The revised effects use different paths, colours and timing. Small actions stay close to the side of the well. Larger ones reach across the scene behind it. The streamer mesh has 88 segments, a satin highlight and a narrow hem. Rounded flying petals share the existing particle pools.

| Playground event | Visual response | Capture age in seconds |
| --- | --- | ---: |
| `lock` | One short curl in the piece colour and a small seed puff. The first lock of a shape sends up its kite. | 0.28 |
| `drop` | The next lock sends a faster, straighter stroke and a taller spray. | 0.28 |
| `clear` | Cream curls unfold from the cleared row on both sides. | 0.41 |
| `double` | Turquoise and blue strands weave past one another as a gust crosses the valley. | 0.36 |
| `triple` | Pink, violet and peach curls nest above a wave of flowers in the piece colour. | 0.48 |
| `quad` | A warm fan lifts into a sunbreak with rising leaves, racing light and a response from the flock. | 0.46 |
| `spin` | A close helix pairs the piece colour with violet. | 0.65 |
| `combo` | A turning column of seeds and ribbons grows with successive waves. | 1.22 |
| `streak` | Consecutive clears raise the kites and sustain the whirl. When the chain ends the wind releases in a long sweep. | 1.36 |
| `b2b` | Gold strands cross behind the well and loop back on themselves. | 0.84 |
| `level` | A blue and an orange spiral climb from the valley, a new balloon launches and the weather advances. | 0.78 |
| `festival` | Seven shapes complete the kite set. The seven colours separate as their ribbons accelerate at different rates. | 1.36 |
| `perfect` | The largest gust brings the kites together under a double rainbow with sunlight, petals and a mixed meadow bloom. | 1.60 |
| `over` | The kites come down, the wind settles and dusk gathers around the mill and fireflies. The underlying weather clock continues into the next round. | 5.00 |

A quiet lock still counts towards play when lock effects are disabled. The existing quality, reduced motion and flashing controls remain in place. The gameplay rules, piece timing and scoring are unchanged.

## Verification

Run `npm run dev:playground` and start with [the first view](http://localhost:5173/playground.html?effect=verdant-hills&maxFps=30&hud=0&t=12). The review used an isolated Vite instance of this playground to avoid other themes reloading mid-capture. Keep the 30 fps cap. Wait for `window.__PLAYGROUND_READY__ === true` and check the canvas and browser console together.

- Append `&level=1` through `&level=7` to compare weathers at the same time. Remove `t` for live motion. The clock alone was also checked at 78 and 188 seconds.
- Append `&event=perfect&eventAge=1.6` or use the event and age in the table. Use `&kites=5` with `over` to see the kites descend. In the game the check used four keyboard drops in single-player, followed by a direct call to the active theme's perfect-clear reaction to inspect the occupied board at peak brightness.
- Captures covered High on WebGPU and WebGL2, Minimal on WebGPU and a 500 × 844 Low portrait view. The default opening, all seven weather states and each event in the table were inspected. One double-clear capture lost its WebGPU device during repeated page changes. The same frame rendered cleanly in a fresh session. The cause was unresolved. No shader validation errors appeared in the successful captures. Chrome reported that Windows ignores the adapter power preference in the game.
- All 1,112 tests in 29 targeted suites passed, including both shader backends, asset loading and disposal, layout, flight paths, reactions, restart lighting, theme lifecycle and reduced flashing. ESLint for the changed theme, playground and tests, project type checking, theme lifecycle audit, dependency boundaries and the palette check passed.

### Rendering cost

The readings below come from separate short playground captures in Chrome on NVIDIA Blackwell with the High tier at 1440 × 810. The first two held time at 12 seconds. The third let the simulation advance. All ran with `maxFps=30&profile=1&trackTimestamp=1`.

| Measurement | Previous, fixed | Revised, fixed | Revised, moving |
| --- | ---: | ---: | ---: |
| Frame interval, median / 95th percentile | 33.4 / 35.4 ms | 33.3 / 34.9 ms | 33.3 / 34.6 ms |
| CPU time, median | 2.0 ms | 2.3 ms | 3.6 ms |
| GPU time, median | 1.46 ms | 1.79 ms | 1.44 ms |
| Estimated GPU memory | 86.62 MiB | 92.25 MiB | 92.25 MiB |
| Render targets / textures / geometries | 15 / 25 / 46 | 15 / 26 / 46 | 15 / 26 / 46 |

The measured cost is one texture and roughly 5.63 MiB of extra GPU memory, with no added scene pass. Each sample contains over 250 frame intervals and only eight GPU timestamps. The host was shared and the cap limits what can be inferred about higher frame rates. These figures describe this device and resolution. A long session on an integrated GPU remains unmeasured.
