# Golden Forest · The lantern shore

Visual review and implementation, 12 December 2026. This continues [the November lake pass](GOLDEN_FOREST_LIVING_LAKE_2026-11.md).

| Previous golden hour | Revised golden hour |
| --- | --- |
| ![Original gold haze, sparse ridge and boat against the jetty](golden-forest-living/december-original.webp) | ![Colored ridges, deeper shore and a red boat clear of the dock](golden-forest-living/december-lake.webp) |

Both frames use the default seed, High quality, a 16∶9 landscape lens and eight seconds of the same quiet hour. The solo board hides the middle of the water. The island and sun stay to its left, with the lamp, boat and leaning pine to its right. The portrait lens keeps the sun and island together and crops the dock.

## Audit and response

| Area | Finding | Change |
| --- | --- | --- |
| Spruce and pine | The fine spruce shoots merged into heavy teeth against the sky. A stray spray floated in front of the lake on Minimal. | Split the hanging sprays into finer silhouettes, changed the needle and bark light, and retained the foreground spruce's supporting limbs on every tier. The other lean-tier trees keep their short bark draw range. |
| Islet, distant hills and mountains | The bent pine was worth keeping. Sparse trees and a pale ridge made the distance look empty. | Added three young trees around the islet, filled the wooded slopes with a separately seeded understorey, and deepened the folds and snow light on the ranges. The canopy and understorey share one instanced draw. |
| Lake and reflected sun | The planar mirror was convincing. The amber cast obscured differences between sky and depth. Every pixel processed every possible ripple. | Rebalanced deep water and glints, packed the active ripples into a short list and added directional wakes only in the inlet. Reflections follow the same swimming paths and event geometry. |
| Low sun, haze and mist | The sun, shafts and warm veil could merge into a large pale patch. The long cloud bands shifted together. | Reduced the near-sun veil, balanced the exposure and shafts under hot play, varied the density of mist and gave the cirrus several speeds. The first stars show through cloud breaks at white night and game over. |
| Reeds, rocks and near water | Uniform blade ends and bright stones competed with the water. The sheltered water was bare between events. | Added tapered seed heads and varied their light. Tuned moss on the stones and placed instanced lily pads with flowers in sheltered groups. The sun's path and the area under the board stay open. |
| Dock and rowboat | The hull used the wrong paint channel and read as timber. Its centre line left less room than the combined half widths of the hull and planks. | Used the strake mask for red enamel, added a pale stripe and plank grain, lit a lantern at the jetty and aligned the boat with the dock. |
| Birds, drifting motes and movement | The articulated crane flock already gave scale to the sky. The water lacked an equally legible close subject. | Kept the cranes. Two loons paddle on nested paths, turn their heads and dip their bills. Their headings drive V-shaped wakes. Fireflies have brighter cores, while airborne dust follows the light. |
| Board, queue and score | Default glass and the translucent upper well picked up the sky during large effects. | Scoped dark blue-green glass, brass highlights and mint rails to ordinary solo play. Kept the danger, Still Air, Stillfall, Odyssey and Infinity overrides. Separated the seven piece colors and reduced the pulse and shimmer. |

![A loon passes the boat alongside the jetty](golden-forest-living/december-jetty.webp)

### Mooring and assets

The boat centre is 2.47 m to the open-water side and 6.38 m along the jetty in the jetty's local coordinates. Its resting heading matches the planks. A test transforms the complete animated hull bounds into dock space 30 times per second over three minutes, applying the strongest rock on every sample. The smallest measured separation was 0.759 m. The nearest loon centre stayed 1.36 m from the moving boat bounds.

The Blender MCP build used the repository's seeded needle and prop generators in a separate authoring scene. The revised foliage and props add 49,168 bytes to the two GLBs combined. The props contain the lantern, a 920-triangle loon and an 804-triangle lily group. The icon is a circular render from the golden-hour icon lens in mist. Its AVIF twin and Odyssey passage colors come from the same master.

### Rhythm and event effects

The existing five hours last 120 seconds each and the five weather states last 96 seconds each. At a fixed level the two cycles realign after 40 minutes. A level advances the light independently. Drifting cloud detail, wakes, changing bird poses, pollen, glints and the wind continue through the holds.

| Trigger | Visible response |
| --- | --- |
| Lock | A short amber spray on the landing side at the piece's row and a small ring in the lake. |
| Hard drop | A bright splash and cool droplets that land in separate rings. |
| Single | A low stroke of gold from the cleared row, with a shaft of sunlight. |
| Double | Two pale arcs of spray and a second ripple. |
| Triple | Three fans of light on each bank and a front of wind through the trees. |
| Four lines | Staggered fountains, the full sunburst and a wave that rocks the boat. |
| Combo | Glints move along rose and gold ribbons. Light spreads along the reeds and trees. |
| Streak | A rising curve of sparks over the growing vortex on successive singles. |
| Twist | A blue and amber double helix over a spiral in the water on the piece's side. |
| Back to back | Twin strokes follow the surge down the reflected sun. |
| Perfect clear | Fireflies unfold into wings, then scatter into falling gold. The cranes lift, the ribbons light and a wave crosses the water. This figure takes precedence on simultaneous clears. |
| Level up | Rising streams of dust, a flock crossing, accelerated clouds and a change of hour. |
| Game over | The sky deepens toward blue and the lantern and stars become more prominent. |

![Perfect clear under a burning sky](golden-forest-living/december-sunset.webp)

The additional curves use one bounded instanced draw with a shared buffer. Each event samples its curves once, then the vertex shader moves the points. The draw warms with a collapsed quad and disappears when the last particle expires. Sparse effects draw only up to the last occupied slot. All tiers keep the same event vocabulary. Minimal omits the swimming birds and their wakes. The two lightest tiers use six lily groups instead of twelve.

## Verification

![Triggered perfect-clear effect with a live solo stack](golden-forest-living/december-solo.webp)

- The Chrome DevTools captures cover WebGPU and WebGL2, High, Low and Minimal, portrait, all five hours and the events above. The scene passed both node builders. No WebGPU validation errors or TSL warnings appeared in the successful captures.
- A running solo game was played with keyboard drops. The perfect-clear effect was then triggered with a stack still present to test contrast. A second run combined four lines, back-to-back and perfect clear with both accessibility settings enabled. The new particles used 35% motion and 2.8% of the normal intensity in combination.
- The playground ran at a 30 fps cap at 1280 × 720 on the available NVIDIA GPU. In the final samples the live lake had a median frame interval of 33.4 ms and a 95th percentile of 37.5 ms. A held perfect-clear frame measured 33.3 and 34.3 ms respectively. These short, capped samples include other activity on the machine. They do not measure uncapped throughput, the cost of starting an event or performance on an integrated GPU.
- The real asset tests cover separation, wake placement, ring compaction, event capacity and rest, overlapping clears, resource disposal and WGSL and GLSL generation. The gallery and raw capture logs for this run are local under `artifacts/golden-forest/`.

To reproduce a frame, run `npm run dev:playground` and open [Golden Forest at eight seconds](http://localhost:5173/playground.html?effect=golden-forest&maxFps=30&t=8). Add `&event=perfect&eventAge=1.67` for the wings, `&level=4&air=clear` for a white night or `&look=9.35,0.46,-3.3,17` for the dock. The event names are in `src/playground/effects/golden-forest.effect.js`.

## Clouds over the lake · 16 December 2026

| Earlier sky | Moving cumulus and cirrus |
| --- | --- |
| ![Flat streaks over the mountains at eight seconds](golden-forest-living/clouds-original.webp) | ![Sunlit banks reflected in the lake at the same instant](golden-forest-living/clouds-lake.webp) |

At sunset the original cloud bands merged into a flat patch of orange. The low sun gave the lake a strong reflection, but there were few distinct shapes for it to mirror. Early versions of the new cumulus also put the brightest crown behind the piece queue. The opening now places a smaller bank over the island and a taller one over the right ridge. The wind gradually carries them past those landmarks.

![The new clouds frame the queue in a running solo game](golden-forest-living/clouds-play.webp)

- The [Blender generator](../scripts/blender/golden_forest/clouds.py) builds a three-dimensional bank and bakes opacity, direct sunlight and diffuse skylight into a single 2048 × 320 map. The final bake reproduced the preview byte for byte. The PNG adds 378,427 bytes and the asset directory stays below its 4 MB limit.
- The [sky shader](../src/themes/golden-forest/golden-forest-clouds.js) moves the lower banks and high cirrus independently. Smaller eddies lift through the crowns. The base scatters less direct light to soften the horizontal line that appeared twice in the mirror view. The existing weather and level clocks drive cloud cover and motion. The sky and its reflection share the same material.
- Low and Minimal use one bank. Higher settings add a slower bank and finer wisps. The sky keeps its existing draw count and needs no real-time volume integration. If the map fails to load, the cirrus still moves.
- Chrome DevTools captures covered all five hours and weather states, a level change, portrait and landscape, and both WebGPU and WebGL2 on High and Minimal. The production solo run included keyboard drops and a triggered perfect clear. No GPU validation errors or TSL warnings appeared.
- At 1280 × 720 with the playground capped at 30 fps on the available NVIDIA GPU, one short live capture had a 171 ms 95th percentile frame interval. A warmed repeat over 347 live frames measured 33.3 ms median and 34.0 ms at the 95th percentile. A held golden hour measured 33.3 and 34.6 ms. These samples leave uncapped and integrated GPU performance unmeasured.

To compare lighting, open [the ember sunset](http://localhost:5173/playground.html?effect=golden-forest&maxFps=30&t=8&level=2&air=burning-sky) or [a white night with a breeze](http://localhost:5173/playground.html?effect=golden-forest&maxFps=30&t=8&level=4&air=breeze). The local gallery at `artifacts/golden-forest-clouds/index.html` includes six matched comparisons and the solo captures.
