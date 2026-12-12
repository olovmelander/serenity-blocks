# Forest in moonlight

December 2026 · Visual audit and implementation notes

## What the first captures showed

The moon behind the owl, the tall spruce silhouettes and the open space down the middle already framed the board well. The theme also had a rigged eagle owl, a changing sky, a firefly simulation and a set of woodland figures. At playing distance several of these details disappeared. A bright veil filled the gap below the moon. A fixed sequence of glances and repeated interruptions during fast drops made an animated bird appear still.

| Area | Finding | Change |
| --- | --- | --- |
| Moon and mist | Bloom softened the disc and left the owl in deep shade. The light below it filled a broad patch. | Keep the lunar surface visible through a moving veil. Break the light into two moving groups of shafts in the existing low resolution light pass. Fade them near the bird. |
| Spruces and depth | A hard distant edge, dark needle clumps and similar green values flattened the view. | Rebalance the ridges, haze and reflected blue light. Separate the nearest drooping branches from cooler, softer stands in the distance. |
| The elder | Repeated stretch in the bark made the trunk look smooth. | Add world-space grooves, light catching the edges of bark and more distinct moss around the roots. |
| Ground cover | Grass, ferns and patches of ground merged into one green band. White flowers were easy to miss. | Separate the greens, vary the ground and leaf highlights, cup the petals and warm their centres. |
| Fallen wood | The brightest caps were distant and small. | Reuse the Blender windfall on the right, place a cluster of mushrooms against its actual surface and pick out the cap edges and gills in cool light. |
| Fireflies | Bright long trails competed with the moon. Animals could disappear inside their own burst. | Shorten the trails, keep warm centres, soften competing waves and set a little blue mist behind the forming animal. |
| Events | Several successful moves read as differently sized sprays of points. | Give the cues distinct shapes, timing and colours. Keep small moves local and reserve the large span for a perfect clear. |
| Solo interface | The generic plate and bright scene could compete with pieces. A placeholder in the preview hid this. | Deep blue-green well, fine lit edges, warm trim and seven distinct piece colours. Use the real solo well preview with its measured board and panel bounds. Keep the danger state. |
| Narrow screens | The board could hide the bird. | Reframe the perch in the left margin and reduce the reach and intensity of trails as the side space narrows. |

## The owl

The bird was rebuilt through Blender MCP from the project's own generator in `scripts/blender/forest_owl`. The updated crown, facial discs, brow, bill, cheeks, throat, breast and wings carry overlapping layers. The eyes have curved corneas, amber irises and moving reflections. The lids close over the eyes. Feather tips move during a ruffle and the backlit flight feathers show their bars. A shared part code at the three corners of each triangle prevents spurious markings at material boundaries.

One skinned mesh contains 734 feathers, 19,898 triangles and 110 bones. The packed owl is 583,036 bytes. The entire Forest asset directory is 3,744,165 bytes against a 3,750,000-byte limit. There is little headroom for extra assets. At a close inspection distance the edges of individual feather vanes are still faceted.

The game poses the rig at runtime. It can turn and tilt the head, blink, shift its grip, shake out its plumage, stretch, preen and doze. When watching a firefly it selects a nearby visible insect, follows the same simulated position through the dim part of the flash, then lets it go. Repeated drops have a cooldown so the owl has time to finish a gesture.

The flight planner chooses branches, routes and excursions. A stronger launch gives way to slower strokes, asymmetrical wing trim and glides. The wings cup on approach, the tail fans, the feet reach and the body settles. A regression test covers an exit that previously crossed the pine when the destination lay directly beyond it. Reduced motion keeps the owl at home.

## Variation over a run

The tree layout stays familiar. The owl gets fresh choices in ordinary play. Use `?forestSeed=419` in the game to reproduce a night. The existing five light states advance on a 120-second rhythm and with level changes. The weather changes independently every 96 seconds through still air, rising mist, wind, a clouded moon and the firefly dance. Local movement in the mist, light beams, plants and insects continues during transitions.

| Gameplay cue | Visual response |
| --- | --- |
| Piece lock | A short gold flick at the placement height |
| Hard drop | A descending silver trace and dew at impact |
| Single | One low amber sprout |
| Double | Two pale and mint arcs as the white flowers open |
| Triple | Three curling stems of spores and a response from the mushroom caps |
| Four lines | High sweeps, a woodland animal assembled from fireflies and a flight across the moon when the owl is free |
| Combo | Braided climbing gold and mint trails that grow with the chain |
| Streak | A second mint curl and accumulating warmth |
| Twist | A violet and pearl double helix and a head tilt |
| Back-to-back | A lunar ring with a delayed inner echo |
| Perfect clear | Two fans of luminous flight feathers, a white-gold woodland figure and falling gold light |
| Level up | A wind of tumbling leaves, a change of light and a possible new perch |
| Game over | A veil across the moon, descending lights and a resting owl |

## Checks

- Reviewed the original scene and the isolated study, then checked the integrated theme in the playground. Captured the 13 cues above on High WebGPU, portrait at 390 × 844, and a Minimal WebGL2 perfect clear. The final playground captures had clean consoles.
- Opened a running solo game at 1440 × 810. Inspected the board at rest and invoked the four-line theme cue directly. The score therefore stays at zero in the cue capture. Chrome reported its Windows adapter preference warning and blocked audio autoplay in the isolated profile. No WebGPU validation errors appeared.
- In the High playground at 1280 × 720 on NVIDIA Blackwell with a 30 fps cap, median frame spacing was 33.3 ms both at rest and through a perfect clear. The 95th percentiles were 34.0 and 33.7 ms respectively over 144 and 160 intervals. CPU submission time at the 95th percentile was 6.0 and 6.7 ms. The longest intervals were 65.1 and 43.7 ms. These are brief samples on one machine. They do not establish an uncapped frame rate or performance on an integrated GPU.
- The new luminous curves use one reusable mesh with at most 36 strips of 56 segments, halved in both dimensions on tiers without post-processing. It is hidden when idle, prioritises the perfect clear and respects motion and flashing settings.
- 1,114 tests passed across 21 suites, including the Forest tests, shader generation for both backends, asset limits, owl motion, route clearance, board colours, interface styling, lifecycle and accessibility checks. Scoped lint, type checking, theme lifecycle audit and dependency boundaries passed.

## Reproduce the views

Run `npm run dev:playground` and open one Forest view at a time. Append these parameters to the local playground URL.

| View | Query |
| --- | --- |
| Clearing | `?effect=forest&hud=0&maxFps=30&t=8` |
| First light | `?effect=forest&hud=0&maxFps=30&t=8&level=3&air=mist` |
| Flight with a following camera | `?effect=forest&hud=0&maxFps=30&owlCam=4.2&owlTilt=4&owlFocus=.28&owlTrip=direct&owlTo=pineLow&owlAt=1.6` |
| Preening | `?effect=forest&hud=0&maxFps=30&owlCam=2.14&owlTilt=3&owlFocus=.36&owlTrip=preen&owlTo=left&owlAt=1.45&owlHold=1` |
| Perfect clear with preview board | `?effect=forest&hud=0&maxFps=30&t=4&board=1&panel=1&event=perfect&eventAge=1.6&animal=stag&stand=1` |
| Fallback | `?effect=forest&hud=0&maxFps=30&t=6&event=perfect&eventAge=1.6&forceWebGL=1&quality=Minimal` |
