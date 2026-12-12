# Vesper Chrysalis • The first flight

Visual audit and implementation record · 12 December 2026

The original theme's best idea was that a piece leaves its colour in the lake. Its moths, silk, reflective water and six shifting hours already gave the scene a sense of time. The missing payoff was an animal that could leave the jewel. The projected wing shapes behind the facets and the luminous combo wings both ended where they started. There was no lasting difference between a fresh shell and one that had seen a long game.

![Live single-player board with a butterfly drying its wings beside the card](live-wings.webp)

## What changes during play

A perfect clear starts the sequence immediately, including when the game reports it separately at the end of a cascade. A quad or a chain of seven or more also opens a shell at **56% maturity**. This gives a sustained run a way to see the flight without a perfect clear. At full maturity the next clear, level or sufficiently large combo increase can open the shell. These thresholds control only the scenery.

| Progress source | Contribution |
| --- | --- |
| Lock or hard drop | 1.2% or 1.6% |
| Cleared rows | 5.7% per row |
| Later cascade wave | 3.5% per depth beyond the first, up to six increments |
| Twist | 8% with a clear, 2.4% without |
| Back-to-back difficult clear | 6% bonus |
| New link in a combo | 0.6% times the chain length, capped at 4% |
| Level gained | 8% |

Resting changes the weather and the light. It cannot ripen the shell by itself. A chain breaking sheds the preview wings while keeping earned maturity. A new game in the same scene keeps its generation. A fresh scene starts with the blue swallowtail. A graphics rebuild during a flight preserves its age, generation and cues.

| Time after the trigger | Motion and light |
| --- | --- |
| 0–1.1 s | The folded animal pushes against the glass. The seams brighten and the facets clear. |
| 1.1–2.8 s | Six panels pivot apart on staggered hinges. A silk pulse and scales mark the break. |
| 2.8–4.65 s | The body moves forward. The forewings lead, the hindwings follow and the curled edges straighten. |
| 4.65–7.3 s | Two drying strokes settle to a full wingspan. The flowers and water answer. |
| 7.3–16.4 s | The butterfly lifts, banks over the water, crosses the scene and recedes into the evening star. Four moving tips shed scales. Small butterflies accompany it. |
| 16.4–19.7 s | A halo opens around the star. The empty shell dissolves along the facets. |
| 19.7–26.2 s | Four winding threads and inward-moving sparks form the next shell. With no further play it reaches two thirds of full size. The first 40% of the next generation's progress fills out the rest. |

Play during the sequence feeds the next generation. Another qualifying performance can reserve one more hatch. This keeps the current flight intact and bounds the queue. The same clear's two notifications within 450 ms count once.

![Six cut glass panels opening around the folded swallowtail](opening.webp)

## Scene audit

| Element | Finding and revision |
| --- | --- |
| Chrysalis and silk | The earlier opaque cut suggested a figure through shading. The original 360 triangles now form hinged panels. Translucency, fractures, the gold diadem and small wing presses make maturity visible between clears. The light, resting insects and glints follow the changing size. |
| Giant butterfly | The silhouette needed to read from the board as well as in close-up. The new Blender rig flexes lobed wings with scalloped edges and long hindwing tails. The abdomen, antennae and legs have their own motion. Six pigment families, three types of markings and seeded variation change vein count, eyespot position, band curvature and colour. |
| Small butterflies and motes | The old flock had little connection to the figure inside. The new generation tints the flock. Some land on the facets, some follow the adult, and others stay near the shell. Different sources retain their colours in the shared particle pool. |
| Planet, moons and star | The planet and rings previously touched the jewel in the solo layout and made a moon hard to find. Moving and resizing the planet opens space around the silk. Bands on the dark hemisphere, finer rings and two clearer moons add depth. The star and its reflection share the flight's destination, including in portrait. |
| Sky, mountains and colour | Broad cloud washes and soft distant ridges made quiet periods look alike. Broken high clouds, rim light and finer rock silhouettes separate the planes. Cloud density, high sky colour, wind and dew drift on independent clocks over the six existing hours. |
| Crystal banks and reeds | Similar brightness across the spires made the shores read as a single border. Uneven heights, amethyst and blue-green inclusions, and rising bands of light give each shore a distinct response. Small tips of light pick out the reeds. |
| Water and reflections | Excessive movement broke up the subject. Quieter slopes give the reflected wings room. The mirror uses the same pose as the main camera. A local pool of moving light follows the flight and fades before the star. The least expensive tiers retain highlights without the extra mirror pass. |
| Lotus flowers and pads | Bright blooms used to wash out to a solid colour. Veined petals and darker pads keep their shape as they absorb and release a piece's light. The takeoff and the swell from a triple reach the flowers at different times. |
| Board, HUD and picker | The original palette contained three close amber tones and two pale blues. Gold, rose, sea green, violet, pearl, orange and sky blue separate the pieces. Softer trails and glow keep the ghost visible. The post pass protects the live card and scoreboard. The picker icon is a circular capture of the first generation, with a matching AVIF. |

![A green swallowtail banking over the lake, reflected below the open shell](flight.webp)

## Event language

| Event | Visual response |
| --- | --- |
| Lock | A single coloured messenger flies to a lily. Light runs down the thread and the folded wings stir. |
| Hard drop | Three trails, a lake impact, scattering fireflies, a stronger swing and a wing press. |
| Single | One line of light on the glass accompanies the pair of row streamers. |
| Double | Two answering runs climb the spires on opposite banks. |
| Triple | Passing waves lift fountains of pollen from the lotuses and gather light into the shell. |
| Quad | A brief hush releases the prism ring, a broad sky arc, four water fronts and a flock. Maturity can carry this into the hatch. |
| Spin without a line | A vortex in the water and moving gold points tug the silk. |
| Twist clear | A stronger golden helix wraps around the swinging shell and the row effect. |
| Cascade | Later waves widen and brighten the train. Alternating coloured crests cross the water. |
| Back-to-back | Gold travels along the silk and gilds the veins and crystal chime. |
| Combo | Luminous wing bands grow with each link, then eyes open and the aurora rises. They recede as the physical butterfly emerges. |
| Chain break | The borders fray and shed scales. A new link can catch the retreating wings. |
| Level | The next hour colours the sky and a meteor shower crosses the scene. |
| Perfect clear | An immediate or delayed crown lights the lake and starts the full performance. A delayed notification avoids a duplicate clear wave. |
| Game over and return | The sky cools, motion quiets and the flock thins. Returning play wakes the scene. |

![Silk collecting into a new amber chrysalis](weave.webp)

## Art and verification

Blender MCP created and keyed the 21-joint performance in a separate scene. The exported butterfly has 3,812 vertices and 6,964 triangles. A 392,143-byte indexed asset carries mesh data, weights, valve assignments, 200 animal poses and 50 panel poses. The game interpolates joint rows once per frame. The CPU samples only four posed tips to shed scales and check clearance over water. The same skin serves the main view and mirror. Material details, flight path, silk, dissolution and final lighting run in the game. The Blender file uses guide materials.

The isolated playground was reviewed first. Fixed-time captures covered every event on WebGPU and WebGL2, Minimal detail, a 390 × 844 phone layout, 21:9 and reduced motion. The portrait approach now follows the viewing ray, keeping the wings above the card. The flight lifts before a tail can cut the water. Reduced motion softens the turns and slows wingbeats and scale emission.

The live single-player check used six actual hard drops followed by a perfect-clear notification through the director. It covered a full cycle with the real queue, score, board and ghost. The zero line count in those pictures reflects this setup. No game rules or scores changed. The private browser logged its audio autoplay policy and the Windows adapter preference warning during game startup. The isolated captures had clean consoles on both graphics backends.

At 1440 × 810 on High, an isolated 30 fps Chrome WebGPU run on this NVIDIA Blackwell desktop measured 859 frame intervals across the hatch, flight, dissolution and most of regrowth. The median was 33.3 ms, p95 was 34.3 ms, p99 was 36.8 ms and the slowest was 42.4 ms. Median CPU submission time was 2.4 ms. The raw profiler uses a fixed 60 Hz threshold for its dropped-frame field, so it counts intentional 30 fps intervals. These measurements cover the capped desktop playground. Phone framing was emulated.

### Repeating the review

Run `npm run dev:playground` and open one view at a time.

- [Live cycle](http://localhost:5173/playground.html?effect=vesper-chrysalis&event=perfect&eventAt=5&ripe=.56&maxFps=30&hud=0)
- [A fixed instant during emergence](http://localhost:5173/playground.html?effect=vesper-chrysalis&event=perfect&eventAt=20&t=22.35&maxFps=30&hud=0)
- [Emerald markings beside the board](http://localhost:5173/playground.html?effect=vesper-chrysalis&event=crown&eventAt=20&t=25.55&board=1&brood=2&level=4&maxFps=30&hud=0)
- [Spinning the next shell](http://localhost:5173/playground.html?effect=vesper-chrysalis&event=crown&eventAt=20&t=44.7&maxFps=30&hud=0)

[Blender source and export instructions](../../src/themes/vesper-chrysalis/assets/ATTRIBUTION.md) · [Earlier review](../VESPER_CHRYSALIS_MASTERPIECE_2026-11.md)
