# Vesper Chrysalis • The lake at dusk

Visual audit and implementation record · 16 December 2026

![The faceted chrysalis over a rose lake, framed by the ringed planet, clouds, distant ridges and crystal shores](lake-dusk.jpg)

The strongest image was already there. You can see the folded animal through the cut stone, follow its tether to each shore and watch it take its first flight. The original shell, silk geometry, emergence rig, growth, opening, flight, renewal and gameplay thresholds are unchanged. The [first flight record](first-flight.md) describes that sequence.

## What the first captures showed

| Area | Finding | Change |
| --- | --- | --- |
| Sky and mountains | Broad streaks ran through most of the sky. Distant ridges had little sense of scale, particularly in the mirror. | Side-lit cumulus beneath a thinner ice layer, a low sun, fir silhouettes, three receding belts of relief, broken snow and light in the passes. The lake samples the same directions and lighting as the sky. |
| Planet, moons and evening star | The planet already read well at a distance. Ring bands were uniform, and a moon could vanish against open sky. The star had little to do at a new level. | Ice lanes with a moving sheen, light on the planet's limb, textured moons and visibility based on the disc and rings. The star opens six petals during the level transition. The planet moves inward in portrait. |
| Both crystal shores | Tall crystals emerged directly from the water. Without something small at their feet their height was hard to judge. | Original Blender rock shelves, broken edges and small quartz fans sit around the original tall points. Wet rims, inclusions and reflected light tie the stands to the water. |
| Lake | The still mirror was worth protecting. Regular glints and intersecting hard-drop ripples could break it up across a large area. | Shorter, less regular reflections of light and a cooler foreground. Waves lose slope where the screen cannot resolve them. Repeated locks leave room for the mirror between illuminated crests. |
| Lotuses, pads and reeds | Unlit flowers nearly disappeared, and flowers repeated the same hard silhouette. | Translucent colour at rest, curled edges and varied petal shapes. The pad rims, veins and dew pick up light. Varied reed clumps, arching leaves and soft seed heads frame the nearer corners. |
| Small butterflies and motes | Several butterflies circled the same target. Wide shots reduced their markings and the golden dust to specks. | Delayed wingtip motion, coloured borders, hindwing tails and separate paths down to the flowers and back. Motes catch light at different angles, with brief glints in the foreground. |
| Game board and stats | Bright bands competed with the card edge during large clears. A busy lake could show through the score. | Reduce chromatic separation and highlights under the live card and HUD rectangles. Give the normal solo well a dark background, a pearl rim and a warm next-piece accent. Keep the seven piece colours, reduce their shimmer and preserve danger and special-mode styling. |

## How the evening changes

The six existing hours run from rose dusk through ember, violet, blue, aurora night and first light. Levels advance the target palette. The independent clock continues to move one hour every 120 seconds. Wind, cloud height and shear, the cold veil of stars, lake glints, petal light, butterfly visits and moon positions change at different rates. The existing fish rings, gusts, meteors, crystal chimes and firefly lifts continue between moves. A game over allows the lake to go to sleep.

The [asset notes](../../src/themes/vesper-chrysalis/assets/ATTRIBUTION.md) give the rebuild steps. One compressed data field holds cloud lighting and terrain relief. It is bundled with Vesper and decoded while the renderer starts. Wind, weather, the palette and the viewing ray determine the image in both sky and mirror. A procedural horizon remains available if decoding fails.

Storing each channel as byte differences before compression reduced the field from 1,098,991 to 709,593 bytes. The runtime decoder reproduced all 5,767,168 original bytes. The production manifest lists the artwork as a dependency of the lazy Vesper theme alone.

## Event choreography

![A perfect clear draws luminous petals above the lake as the shell starts to open](lake-crown.jpg)

| Moment | What to watch |
| --- | --- |
| Piece lock | A coloured moth travels from the board to a flower, which holds the piece's light. |
| Hard drop | Three streaks strike beside the well, the silk lights up and three moths leave for the flowers. |
| One line | A low skip of coloured light crosses the surface as the row leaves the card. |
| Two lines | One shore answers the other in blue and pearl. The tall crystal faces light up. |
| Three lines | Three staggered sprays rise through the wave of opening flowers. |
| Later cascade wave | Alternating arcs climb higher with cascade depth. Curved wakes of scales run across the water. |
| Four lines | The lake holds its breath. Two fans of four coloured paths open, followed by a sweep across the sky and a reflected wave. |
| Spin without a clear | A short loop coils round the stone while the water starts to turn. |
| Twist clear | Two contrary helices climb the silk with a stronger whirl below. |
| Back-to-back | Gold travels from the stands towards the shell, catching the planet's rings and wing veins. |
| Combo and break | Luminous wing bands grow with the chain. The margins shed scales as the wings fold away. |
| New level | The evening star flowers, the constellations turn and a new palette spreads across the water. |
| Perfect clear | Two whorls of pointed petals rise beside the well. A lotus opens on the lake, light rises behind the mountains and the giant butterfly emerges. The separate late confirmation crowns the prior clear without counting its lines twice. |
| Game over | The colour cools and the flock settles. A new lock wakes the scene. |

![A single-player game during a simulated perfect clear, with the original swallowtail drying its wings beside the board](lake-board.jpg)

## Rendering and checks

- The banks share one mesh. A fixed pool draws all the new curves using 24, 36 or 56 slots. The scene and its existing planar mirror reuse those meshes. Minimal omits the small quartz fans. Low and Minimal retain the reflected sky without a planar scene pass.
- Reduced motion limits the trails and petal count. Reduce flashing lowers the dip, exposure change, prism effect and new sky accents. Both settings are read during play.
- Compare `playground.html?effect=vesper-chrysalis&t=26.5&maxFps=30&hud=0` with `&forceWebGL=1`. Wait for both `window.__PLAYGROUND_READY__` and `window.__PLAYGROUND__.diagnostics().duskReady`. Try `&board=1&level=4&locks=6&combo=7&event=quad&eventAge=1.42` or `&event=perfect&eventAge=1.92`. Remove `t` and add `&demo=1&board=1` for the moving demo.
- Fixed-time captures covered 18 event and flight states per backend, all six hours, Minimal, reduced motion and a 390 × 844 emulated viewport. The narrow view crops the outer shores and can crop a ring or wingtip. Both backends drew the scene without shader warnings or validation errors. The live solo check used five hard drops followed by a simulated perfect-clear message. Headless Chrome blocked background music before user interaction.
- In three 36-second High demo samples at 1440 × 810 on WebGPU, the 30 fps cap gave median intervals of 33.3 ms. The first run had a long pause of 817 ms. Repeats with and without timestamp queries had 99th-percentile intervals of 36.9 and 35.6 ms and maxima of 113.7 and 37.6 ms. These are observations on a shared machine. They do not establish an uncapped frame rate, a comparison to the old theme or performance on an integrated GPU. The profiler's default 16.7 ms dropped-frame budget is unsuitable for the capped runs.
- The Vesper suite covers both shader builders, the first frame with no extra downloads, the two data regions, the bank mesh, differing event paths, pool reuse under rapid drops, accessibility changes, seeks and resource disposal. The shared lifecycle, dual-renderer, URL, breathing and reduced-flashing checks also passed.
