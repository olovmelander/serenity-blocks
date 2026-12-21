# Chromadelic Highway

![The seven lanes and their reflected arches under the Velvet Rift sky](highway.jpg)

## December 2026 visual audit

The [November pass](../CHROMADELIC_HIGHWAY_MASTERPIECE_2026-11.md) established the curved road, travelling reflections, orbiting bodies and five skies. I compared the same views at seed 27 against `9344c64d3`, then checked the game with the actual board, queue, controls and score panel.

| What showed up in play | What changed |
| --- | --- |
| The lanes blended into broad patches of colour in the foreground. | Paired highlights, cut-glass seams, moving diamond marks and brighter arch reflections make it easier to follow the road through a bend. Longer, tapered streaks establish a faster foreground. |
| Near arches flattened to white. Their supports read as dangling wires. | A travelling highlight follows the neon, with softer light over the planet. A curved lower spar and suspended prisms give the arches weight. The Blender export uses 992 triangles per support and 84 per winglet. |
| An arch often bisected the giant. The moon sat close to its limb and the second planet got lost behind the controls. | The giant sits farther out, with stronger cloud relief and a tilted, wider orbit. The ice giant has warm, thin rings and sits beside the score panel where it fits. On [narrow phones](portrait.jpg) the board takes priority. The small planet and moon fit beside NEXT and the ice giant drops out. |
| The violet side dominated and long stretches passed without an obvious change in the sky. | Teal filaments, violet dust, changing star brightness and folds of aurora give the sky depth. Each sector holds for about 12 seconds, then blends for 37. The six arch movements run independently. Levelling up advances the sky gradually. |
| Several bursts originated behind the board or left the screen before their shapes were visible. | The effects fit the viewport and fade near the board and score panel. The well has a dark background, pink and cyan edges and a brighter next piece. Alternate boards and danger styling retain their own colours. |
| The circular theme picker cut off the giant. | The [new icon](../../src/themes/chromadelic-highway/chromadelic-highway-theme-icon.png) frames the planet and moon between two arches. To reproduce it, render the playground at 1024 × 1024 with `icon=1&seed=27&t=22&sector=0`, mask to a disc, then downsample to 512 × 512. |

## Event cues

| Trigger | Visible response |
| --- | --- |
| Lock | A ripple on the piece's lane repeats on the rails. The live piece's `shapeKey` selects its colour. |
| Hard drop | A wave across the road throws gold sparks up from the edges. |
| Single | One low arc skips toward the horizon. |
| Double | Two streams cross in pink and ice blue. |
| Triple | Three rising paths open into a fan. |
| Quad | Four coloured streams spread into wings as the rails stretch into a tunnel. |
| Combo | Outward chevrons mark the cascade. |
| Chain | A loop of interlocking links surrounds the well. |
| Twist | Two coloured strands spiral across the highway. |
| Back-to-back | Gold rings and fine radial marks light up together. |
| Level up | A polygonal gate rises among tall gold and blue sparks. |
| Perfect clear | A faceted crown opens between two successive bursts of light. The near arch dims to leave space for it. |
| Game over | The road coasts into shadow as embers drift down and fade. |

![A quad followed by a perfect clear triggered in Single Player](perfect-clear.jpg)

## Reproducing the checks

Run `npm run dev:playground` and open [the highway](http://localhost:5173/playground.html?effect=chromadelic-highway&seed=27&t=19&sector=0&maxFps=30). For the event view, [enable the preview board](http://localhost:5173/playground.html?effect=chromadelic-highway&seed=27&t=8&board=1&event=perfect&eventAge=0.55&maxFps=30). The game capture above used a real hard drop followed by simulated clear events, so the stack and score reflect the drop.

I checked all 13 cues on WebGPU and WebGL2, plus Minimal on WebGL2, Low in portrait, and reduced motion and flashing on the largest effects. The live Single Player checks used 1366 × 768 and 390 × 844 browser windows on the same laptop.

The new sparks share one instanced draw with a fixed budget of 96 to 736 slots by quality tier. The shader evaluates each flight from its launch data. Separate ranges reserve room for the finale during overlapping clears. There is no new full-screen pass.

### Short performance sample

Headless Chrome on an RTX 5080 Laptop GPU, WebGPU High, 1200 × 750, 30 fps cap, seed 27 and a preview board. Every half second a hard drop and lock coincided with a rotating event. After warming up, each 16-second sample contained 461 frame intervals and 15 resolved GPU timestamps.

| Measurement | Before | After | Repeat |
| --- | ---: | ---: | ---: |
| CPU p95 | 2.2 ms | 2.2 ms | 2.3 ms |
| Frame interval p50 | 34.4 ms | 34.3 ms | 34.3 ms |
| Frame interval p95 | 38.1 ms | 38.0 ms | 38.2 ms |
| Longest frame interval | 39.3 ms | 58.9 ms | 46.2 ms |
| GPU p95 | 1.32 ms | 1.66 ms | 0.30 ms |

The typical frame intervals stayed close. The longest interval increased in both runs. GPU samples were sparse, and the capped desktop test cannot establish sustained high-refresh or mobile performance.
