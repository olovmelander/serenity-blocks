# Breathing worlds · Light through a breath

This pass builds on [the living worlds](BREATHING_WORLDS_LIVING_2026-12.md). The reference for the visual audit was `ac4af2b28`, with the same seed, lens, mood and breath on both sides. Each world keeps its original rhythm, moods and slower changes of weather.

## What to look for

| World | In the original | In the revised scene |
| --- | --- | --- |
| Aurora Dreams | The nearest curtains broke into isolated patches. A soft ridge and black spruce flattened the far shore. | Follow the lower edge of the light up through the folds to the pale crown. On release the colour runs back across the mirror lake. Blue snow on the trees and a band of twilight keep the shoreline visible at rest. |
| Sacred Geometry | Bloom joined the three solids in the middle. The floor inscription was hard to follow beneath the gate. | Separate the lilac, gold and rose edges and let the comet mark each side of the gate. The Flower of Life carries the returning stroke across the obsidian. Lamps keep the floor in perspective at rest. |
| Moonlit Waters | The glitter was convincing, but the low islands disappeared into the horizon and the halo lost definition. | Silver light catches the cloud edges on the way in. A broken halo opens around the moon at the top. A blue wake retreats down the moon path and leaves the headlands in mist. |
| Solar Flare | The transit could be mistaken for a spot. At full light the rays crowded the rotating surface. | A fine rim separates the planet from the granulation. Prominences lift into a bending corona. Pearl light travels out through the streamers as the star settles back to its darker surface. |
| Heart Glow | The flower opened well, but its petal tips looked flat and the pond went dark beyond the reflection. | Light travels along the veins to the translucent tips. The open flower lights the pads. Ripples take the warmth out towards the lanterns while the reeds sway back and the bud stays lit. |
| Crystal Prism | The fan read as a wash across the wall. It was hard to see the distance between the quartz and the floor. | A highlight climbs the crystal as the beam strengthens. The fan opens through the shards and pools in broken colour on the floor on release. The last cool light sits below the drifting mist. |
| Volcanic Fire | The fountain formed a white cone and hid the motion of the lava. The distant volcano was lost against the ash. | Separate the rising streams and spread the embers at the top. Wind bends the plume over a backlit ridge. A cooling front crosses the drifting crust and leaves thin hot seams at rest. |
| Ocean Tide | The wave had a clear outline, but the draining beach looked dry. The open water lacked a second plane of motion. | Caustics brighten under the incoming wave. A second swell breaks in patches behind the lace. As the water pulls back, a film on the sand catches the reflected sky and low sun. |
| Zen Garden | The rake lines and moving ring were clear. The maple, moss and stone bases merged in shadow. | Cool moonlight travels over the grooves and catches the maple edges. The ring warms on its return. Lantern light lingers around the stones and moss as the garden grows still. |
| Cosmic Nebula | A bright core dominated the spiral. The clouds, dust and foreground pillars needed more separation, especially during an open hold. | A band of new stars travels along the unwinding arms. The clouds take the light on release. In a long hold the galaxy slowly opens further, revealing rose knots between the gold edges of the cliffs. |
| Ancient Forest | Yellow light flattened the ground and the nearest trunks read as cutouts. The canopy and shafts needed a common source. | Sun and shafts move together behind gaps in the canopy. Light grazes the bark and ferns. Mist rises between the receding trunks on release, leaving pollen suspended over cooler pools of light. |
| Electric Storm | The base met the bottom of the landscape frame. Little of the lacquer reflection survived under the guide. | A wider view shows the glass, base and reflected branches. The filaments uncurl outwards to the glass. Blue afterglow and reflected colour stay on the table as the charge withdraws to the centre. |

## Timing and composition

- Lung fill still drives the main gesture. Two eased signals distinguish the rising and falling halves at equal volume. A third, late signal lets the world respond as the lungs fill. During a pause the existing clocks slow by different amounts in each world. The empty pause leaves a trace of light after the gesture has passed.
- A Sukha open hold starts with empty lungs. Its journey segment reports 100% immediately, so the reveal follows active time in retention and settles over 18 seconds. It never resets on a reminder, counts down or rewards another second. The return remains available throughout. The closing light follows the last part of integration and stays through the final words.
- The lens keeps each world's own framing and opens by up to 3.2% in the long hold and closing light. Reduced motion keeps the camera still and stops the new ambient drift. Two slow seeded changes in light (373 and 157 seconds) cross the existing weather changes. The breath, reminder and journey timers are unchanged.
- Near particles are softer. The edges of the picture stay visible around the instructions, with local contrast behind the header and cue. A timed pause has a fine arc around the count. Free breathing, open holds and hidden numbers have no arc.
- Low and Minimal keep the 30 fps cap. A WebGL2 stage below 24 fps over six seconds can reduce its canvas to 85%, then 72% if still slow. There are at most two adjustments in a stage. The text stays at CSS resolution. No extra post-processing passes are needed. Aurora's [Blender bake](../scripts/blender/aurora_ranges/README.md) replaces the existing strip in the same texture slot.

## Checking the result

Use [the breathing lab](../scripts/breathing-lab/README.md) one world at a time with a 30 fps cap. For example, open `playground.html?effect=breathing&world=deep-relaxation&mood=0&seed=0.5&breath=1&t=12&stage=1&antialias=0&maxFps=30`. For the last light use `session=integration&sessionProgress=0.98`. A fixed frame is useful for comparisons. Use the live pattern to judge timing.

The visual checks included landscape WebGPU, portrait WebGL2 Low, Minimal WebGL2, timed pauses in the game and an open Sukha hold. The guide snapshots use a controlled five-second pause to exercise the dial even on rhythms without pauses. Midpoint and late views use pinned clocks near 10 and 20 minutes. The phone-size checks use desktop Chrome and do not measure a handset's thermal limits.

### Live brightness checks

One cycle plus two seconds per world in the default mood at 1280 × 720, WebGPU High, 30 fps cap, stage sizing, no MSAA. The first column measures the largest change in mean brightness in 100 ms as a percentage of white. The next measures the 99th percentile change in a small area out of 255. The last measures the difference between full and empty lungs as a percentage of white. These are sample runs of the lab’s calm meter, not guarantees for every moment or device.

| World | Whole frame | Local p99 | Breath swing |
| --- | ---: | ---: | ---: |
| Aurora Dreams | 0.55 | 5.3 | 12.4 |
| Sacred Geometry | 0.45 | 5.9 | 7.9 |
| Moonlit Waters | 0.49 | 2.7 | 9.8 |
| Solar Flare | 0.63 | 4.1 | 10.5 |
| Heart Glow | 0.38 | 9.5 | 8.5 |
| Crystal Prism | 0.67 | 5.8 | 11.2 |
| Volcanic Fire | 0.77 | 7.3 | 7.5 |
| Ocean Tide | 0.29 | 9.1 | 4 |
| Zen Garden | 0.37 | 5.5 | 9.5 |
| Cosmic Nebula | 0.5 | 6 | 11.8 |
| Ancient Forest | 0.61 | 3 | 8.1 |
| Electric Storm | 0.49 | 4.4 | 6.7 |
