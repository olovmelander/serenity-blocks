# Ice Temple visual audit

Compared the December revision with `2e906973c` at fixed times in the Ice Temple playground. The [October design](ICE_TEMPLE_VISUAL_OVERHAUL_2026-10.md) established a strong central perspective, the crystal's reflection, a sky visible through the vault and a musical response to play. Those are still the foundation. The central crystal sits behind the well in solo play, so the two aisles also need to tell the player what just happened.

## The view

| Area | Finding | Change |
| --- | --- | --- |
| Columns and arches | Repeated smooth profiles flattened the depth. The thin line of icicles almost disappeared against the sky. | Added tapered fins, paired pointed ribs, hanging stones and irregular families of long and short icicles. Kept gaps for the sky. |
| Inset diamonds | The nearest stones looked like flat grey badges. | Cut a closed 40-face stone in Blender, baked its vertices and faces into the existing mesh builder, and set it in silver. Adjacent faces pick up different colours. The centre, rim and settings react to passing light. |
| Great Crystal | The soft blue centre washed into the surrounding prisms. | Darkened the outer faces, narrowed the light source and added nested diamond inclusions. The core can flare white while casting coloured light. |
| Lake and shards | Broad pale fractures softened the mirror. Small dark shards merged into column bases. | Sharpened the reflected temple, split the cracks into bright seams and fine branches, and added foreground groups of coloured blades and thicker prisms with lit feet and silver edges. |
| Aurora, sky and snow | A palette could hold long enough for the lighting to feel static. Many snow grains read like stars. | Gave the curtains leaning folds and a brighter fringe. The stars turn slowly. Near flakes tumble and show six arms. Glints mark the icicles and shard tips. |
| Light and motion | Blue haze reduced the separation between bays. | Deepened shadows and sent a pool of light along the nave. Its position, width and tint change at different rates while weather, palette, play intensity and level evolve. Higher tiers add oblique shafts. |
| Well, queue and score | Shared styles obscured some local colour choices. Blue and violet pieces were close in value and hue. | Used a dark glass well, a cyan rim, faceted panels and clearer piece hues. The solo overrides leave danger and special mode styles alone. Refreshed the picker image and its derived Odyssey palette. |

## Reading a move

The earlier clear waves communicated strength well. Small clears often differed only in colour and wave count, a spin without a clear lacked a silhouette, and camera sway could carry a figure under the score. The glass now fits the space left by the live well and HUD. A very narrow layout uses the space above them. Higher priority figures keep their place through a smaller follow-up.

| Cue | Visible response |
| --- | --- |
| Lock and hard drop | A piece-coloured impact travels over the lake and catches the stones. Hard drops strike harder and raise an ice crown on tiers that support it. |
| One, two and three lines | A tipped lance, paired wings or a spreading fan accompany the row beams and travelling fronts. |
| Spin and twist clear | A small turning compass marks a spin. A twist clear winds the glass into a helix and throws chips from the sides. |
| Cascade and back-to-back | A cascade steps down from the sanctuary in successive waves. A back-to-back links two diamonds with a delayed answer, including when the award arrives late. |
| Combo and break | Resonance climbs the pillars, the snow slows and can reverse, then the light and snowfall settle as the chain breaks. |
| Four lines | A brief hush precedes a branching snowflake, four wave fronts and staggered fountains at three pairs of pillars. |
| Perfect clear | Two rose windows take the aisles. A second snowflake forms a halo as the first burst fades. A late perfect award crowns the existing clear without repeating its hush. |
| Level and game over | A rising bank of glass accompanies the next palette. At game over the hanging glass falls away and the temple dims, then recovers. |

## Verification

- Checked phase-locked frames at 12 and 113 seconds, the 15 event cases including delayed awards, a 390 × 844 Minimal portrait layout, reduced motion, WebGPU and WebGL2. Checked the actual solo game with Ice Temple pinned in the background settings.
- For a repeatable comparison, open `playground.html?effect=ice-temple&maxFps=30&t=12`. For the perfect clear, use `t=125&board=1&event=perfect&eventAge=1.86` in place of `t=12`. For live play, replace the time parameter with `board=1&demo=1&profile=1&trackTimestamp=1`.
- The temple remains a single 62,559-triangle mesh, up from 50,801. Pins, glows and shafts share one instanced draw excluded from the mirror. Fountains use the existing fixed pool and skip reduced motion. The game-over fade observes reduced flashing.
- A 20-second live sample in headless Chrome on Windows, NVIDIA Blackwell WebGPU, High at 1280 × 720, covered 14 locks and eight clears including a quad. With the 30 fps cap, 572 frame intervals measured 34.2 ms median and 38.0 ms p95. CPU work measured 1.2 ms median and 1.8 ms p95. The 19 render timestamp samples measured 3.68 ms median and 7.64 ms p95. This run does not establish uncapped or physical phone performance.
