# Summer · visual audit and revisions

12 December 2026 · [Earlier Summer overhaul](SUMMER_OVERHAUL_2026-10.md)

## Reading the scene

At the opening of a game, the eye should find the sun inside the right wreath, follow the reflection down to the swimming birds and come back along the flowers to the falling piece. The cottage should still feel inhabited when the light fades. The central column has to work with a real board, next pieces, score and ghost.

I kept the existing camera line across the water, the seven piece flowers, procedural tree silhouettes, modeled swans, mirrored lake, moving weather and white-night cycle. I compared the original and revised views at the same seed and time, then checked the composition again with the single-player HUD.

| Area | Finding in the original or during review | Change |
| --- | --- | --- |
| Pole, ropes and wreaths | The sun aligned beautifully, but the arm and ropes read as plain green lines. Several streamers had almost the same silhouette. | Grew clusters along the birch ropes, arm, shaft and wreaths in the Blender generator. Kept the attachment points. The ten wider strips separate in the wind, curl, roll and catch the light independently. |
| Meadow | High, nearly white daisies crowded the waterline. The lupins became cones in the distance. The red flowers lost their folded shape when backlit. | Adjusted the growth patches and the height of the crest. Reshaped daisy heads, lupin tiers and poppy cups and gave the thin petal rims a warm edge over cooler roots. |
| Shore and lake | Flowers obscured the landing. The gray reflection merged with the low mist, making the skerry hard to locate. | Opened a sight line to the boat and jetty. Increased separation between water, trees and haze. Narrow glints travel across the sunlit ripples. The island birch is taller. |
| Swans | On the first stretch of the voyage the adults overlapped the pole. Level-up birds could spend most of the opening seconds outside the frame. | Start the family in open water. Give the lead bird a directional wake alongside the existing rings. Sample a new flight against the lens once at launch so it enters during the wave. Ambient flights retain their longer approach. |
| House, shed and mast | The cottage faced the eye squarely. The windows had little depth. Branches hung over the roof. In the first live HUD capture the score card hid the pennant. | Turned the buildings to show their sides. Moved the angled shed 18 cm inland onto its terrace. Added pane lighting, curtain shading, a warmer evening glow and flower beds beside the porch. Set the pennant above the roof between two sprays of birch. |
| Trees and hills | Far trees formed a single dark band. The foreground birch competed with the next pieces. | Separated spruce and birch tones, varied the distant ridges around the low sun and shifted the framing tree to the right. The portrait camera keeps both wreaths in frame. |
| Sun, sky, clouds and mist | The original opening was pale across the whole sky. Long stretches changed very little between levels. | Deepened the upper sky, warmed cloud edges and varied the height and illumination of cloud banks. Added a colored corona in showers on the more detailed sky tiers. Cool low mist sits under the warmer shafts. |
| Insects, wind and light | The specks were hard to distinguish from the water glitter. Butterflies stayed close to one height. | Small cores and soft halos define the drifting lights. Butterflies climb in sunny intervals, glide and settle lower in rain. Glow-worms and window light become more visible at dusk. |
| HUD and picker | Bright water showed through the glass. The old picker still showed straight ribbons. | Under measured board and score rectangles, the post pass lowers highlights and cools the background. The light strokes independently exclude both cards on every tier. Shorter trails and gentler pulses preserve the piece colors. Re-baked the picker from the new scene. |

## Movement and play

The existing five hours advance with levels and drift by one phase every 240 seconds. The six weather states each last 76 seconds, including their transition. Shorter, overlapping oscillations now modulate openings in the cloud, shafts, butterfly flight and flashes of reflected sunlight. A change of hour need not coincide with a fresh breeze or a clearer sky.

The game still supplies the timing, row, piece kind, streak and effect settings. The changes are visual. The Summer playground also accepts repeated `event` keys to rehearse simultaneous reactions.

| Playground event | Visual cue |
| --- | --- |
| `lock` | A small rosette in the piece color opens near its landing row. |
| `drop` | A hard landing throws two fans of golden seeds from the base. |
| `clear` | One arching stem on each side follows the cleared row. |
| `double` | Two stems weave together and unfold into a pair of flower heads. |
| `triple` | A staggered three-flower spray opens above the meadow. |
| `quad` | Four fronds turn back towards a radiating sun wheel. |
| `combo` | A cascade winds gold-edged silk and chains of flowers up the board. |
| `streak` | Repeated clears add flowers to a crown above the silk. |
| `spin` | Three curling strokes turn beside the piece while the ribbons wheel around the pole. |
| `b2b` | Two linked loops turn above the skipping stone and its shrinking splashes. |
| `bouquet` | The seventh distinct flower lights the pole and a mixed blossom opens over its head. |
| `level` | A moving wave, rising flowers and the flight of swans accompany the new hour. |
| `perfect` | Staggered giant flowers trace the petal bursts. The previous clear fades as they open. The number in the sky follows the tier's available emitter slots. |
| `over` | Wind and wake settle. Windows brighten, the shadows cool and a final drift of light rises out of the grass. |

## Rendering and reproduction

- One instanced quad mesh draws the luminous strokes. A fixed interleaved buffer holds 768, 1024 or 1408 strokes according to sky detail. Only the used range uploads. A zero-area instance warms the material. The mesh hides at rest. The same event clocks and seeds drive the petal simulation and the outlines.
- The cottage beds reuse the far flower draws and their count allowance. The swan wake uses the existing water surface. The grade uses the existing post pass. No additional full-screen target or reflection pass was added.
- The new props pack is 448,732 bytes. Blender MCP ran the original generator with the revised `scripts/blender/summer_meadow/maypole.py`. The asset manifest records the mesh counts, anchors and SHA-256.
- The picker frame used `t=8&icon=1&hour=0.4&weather=2&fov=40` at 1024 square. Its centered 0.96 crop follows the [disc recipe](THEME_ICON_AUDIT_2026-10-23.md) with contrast 1.10, saturation 1.15 and gamma 0.92. The AVIF twin and passage colors are derived from that PNG.
- Run `npm run dev:playground` and open [the evening](http://localhost:5173/playground.html?effect=summer&hud=0&maxFps=30&t=8), [white-night rain](http://localhost:5173/playground.html?effect=summer&hud=0&maxFps=30&hour=2&weather=3&t=12.4), [the dawn crossing](http://localhost:5173/playground.html?effect=summer&hud=0&maxFps=30&event=level&eventAge=8.7&t=11&hour=3&weather=1) or [a layered clear](http://localhost:5173/playground.html?effect=summer&hud=0&maxFps=30&t=8&board=1&score=1&event=quad&event=b2b&event=perfect&eventAge=1.28&hour=2&weather=3).
- Chrome DevTools captures covered all 14 cues, simultaneous clears, all five hours, Low portrait, Minimal WebGL2 and single-player WebGPU. The single-player stack used keyboard input. Celebrations were triggered directly on the theme to inspect overlap without changing the stack or score.
- In a capped live run the strokes appeared during the combined clear and the mesh returned to hidden after the emitters expired. No graphics validation errors appeared. No uncapped frame-rate comparison, physical phone, integrated GPU or multiplayer test was run.
