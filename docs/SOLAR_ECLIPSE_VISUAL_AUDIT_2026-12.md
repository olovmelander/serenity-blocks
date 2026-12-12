# Solar Eclipse · Visual audit and revision

12 December 2026 · [Earlier design record](SOLAR_ECLIPSE_VISUAL_OVERHAUL_2026-10.md)

The strongest part of the original scene was the space between the black disc and its reflection. It gave the board a quiet centre and made a streak of light visible twice. The revision keeps that composition. The sun occupies the left side in landscape, the volcano and waders balance it on the right, and the most active effects originate outside the well.

![The original scene and the revision at the same time and quality](solar-eclipse-captures/december-comparison.jpg)

## What changed

| Area | Finding in the original frames | Revision |
| --- | --- | --- |
| Moon and corona | The disc read clearly. The pink edge disappeared into the white halo, long rays merged into a grey fan and bright events could wash across the disc. | Separate the broken pink chromosphere from the white inner light. Layer cooler moving strands along the long streamers. Mask the diamond spikes, lens ghosts and bloom at the moon so its silhouette survives the brightest clear. |
| Sky and sunset | At rest, much of the upper sky was empty. The brightest colour ran almost evenly along the horizon. | Keep faint stars visible between combos. Let exposure bring out more stars and earthshine. Add a diagonal dust lane, brighter planets and a moving patch of amber light below a cooler blue sky. Keep the occasional comet. |
| Clouds | Shallow dark bands repeated in the mirror. Distant vertical cloud forms were hard to distinguish from the haze. | Vary the coverage and edges of low banks, heaped towers and the high broken deck. Light the rims from the sunset sector. A thin lenticular cap can form over the summit. |
| Volcano and ridges | The low cone resembled another hill. A flat snow stripe gave little sense of the direction of the light. | Raise the cone and separate the ridges with haze. Cut gullies into the snow line, shade the two faces differently and let the summit emerge from the moving shadow. |
| Water and salt | The reflected moon touched the lower edge. The cracked floor disappeared in the dark foreground and the fastest shadow bands could shimmer at distance. | Raise the horizon from 60% to 56% of the image height. Keep the reflected sky tied to the same rays. Add wind detail, irregular crystalline edges and glints on the wave fronts. Filter narrow waves against the area a pixel covers on the water. |
| Birds | A moving flight was easy to see. The wading flock was almost indistinguishable from marks on the far shore. | Keep the distant flock and give three waders their own feeding patches 25–32 metres from the lens. Anchor elliptical wakes to their feet. Space out the flying line and vary wingbeats and glide. Great clears lift the near birds' wings in succession. |
| Solo UI | The wall colour was unrelated to the sky. Two warm pieces were hard to separate. On a tall phone the queue clipped the moon. | Use a rose wall and warm gold accents, separate all seven piece colours and lift the garbage colour out of near-black. Soften glow behind the board. Fit the moon and camera movement to the space above the live queue. Keep the board dimensions and danger styling. |

The flamingo mesh was regenerated through Blender MCP with [the project generator](../scripts/blender/solar_eclipse_flamingo.py). The wider hooked bill, curved neck, pink mantle and stepped black flight feathers matter most on the three nearby birds. All birds use the same 600-triangle model and 16-bone rig. The birds and their reflections still take two instanced draws together.

## What changes during play

![The same level at six points in the cycle](solar-eclipse-captures/december-clock.jpg)

Each palette step takes 100 seconds at a fixed level. A level-up eases the light forward an additional step. The five weather phases take 332 seconds together. The edge of the shadow drifts over 310 seconds, its reach changes over 173 seconds, flights use 66-second slots and the comet has a 290-second period. Shorter changes in the brightest direction, the wind, star visibility and the birds' poses keep the intervals between those changes active. All remain functions of the scene clock so the same shot can be replayed.

## Gameplay reactions

The existing director still resolves simultaneous events and tracks each player's consecutive clears. The sky and water share the results. A quiet lock adds detail that can build up over several placements. The largest change in light is reserved for the diamond and the return of daylight.

![The quiet scene and seventeen moments in the event sequence](solar-eclipse-captures/december-events.jpg)

| Trigger | Visible response |
| --- | --- |
| Piece lock or positioned meditation input | A mote in the piece colour travels to the corresponding part of the limb. A bright knot grows into a standing arch or sheet of plasma. |
| Hard drop | A faster three-strand trail reunites at a taller arch. |
| Single | One bead, an eruption or jet, and a gold ellipse across the reflected disc. |
| Double | Two beads and bright moving crests between bands of shadow on the salt. |
| Triple | A cool outward wave picks out the fine corona rays. |
| Four lines | The moon slips aside for a diamond ring. A plume escapes, a glitter path opens on the mirror, a second wave follows and the waders lift their wings. |
| Spin without a clear | Short cool arcs and a small turning wake. |
| Clearing twist | Long rose spirals in the corona and a bright spiral in the water, layered over the line count. |
| Combo | A longer exposure reveals stars, streamers and earthshine as the water goes still. The exposure eases back when the chain ends. |
| Cascade | Successive waves fan streaks out from the limb. Every third wave can launch an additional plume. |
| Back-to-back | A blue expanding shell and two staggered ejections at different angles. |
| Level-up | A meteor shower above the far shore, a travelling horizon pulse and a change of light. |
| Perfect clear | Alternating warm and cool rays open around the sun. Pillars of light rise over the horizon and extend into the water. The shadow returns across the scene. |
| Perfect clear settled after the final wave | A late crown extends the diamond and adds light to the existing clear. The same wing movement continues without restarting. |
| Game over and return | The moon uncovers a warm crescent and the sky brightens. The next run or the end of the hold brings the shadow back across the flat. |

![The diamond, crown and light pillars during a perfect clear](solar-eclipse-captures/december-perfect.jpg)

## The live board

The solo captures use keyboard drops. The perfect-clear frames use the game's event bus to trigger the reaction on that same stack so the pieces stay in view. The portrait captures use a 390 × 844 browser viewport.

![Solo gameplay and the peak of a triggered perfect clear](solar-eclipse-captures/december-game.jpg)

![Portrait framing before, after and during a perfect clear](solar-eclipse-captures/december-portrait.jpg)

## Rendering and motion

- The sky, the air and water trails, and the flock with its reflection retain the existing five scene materials. Locked pieces, meteor showers and cascade fans share the trail pool. The renderer reuses planned flight paths between crossings.
- The shader skips unused tails of the prominence, ripple and streamer tables. The salt search uses a loop over nine neighbouring cells. Minimal keeps the disc, coloured horizon, mirror, birds and event responses while omitting the cloud field and salt detail.
- Reduce motion holds the camera steady and disables the extra drop forks, meteor flights, wing salutes and racing bands. Reduce flashing independently scales the bright sky, ring and post effects, including changes made during a clear.

## Replaying a frame

Run `npm run dev:playground` and open [the quiet scene](http://localhost:5173/playground.html?effect=solar-eclipse&maxFps=30&t=14). The times in the clock sheet are minutes and seconds. Use `t` in seconds, with `level=1` and no weather override. Add `forceWebGL=1` to check the fallback.

| Frame | Additional query parameters |
| --- | --- |
| Lock reaching the limb | `event=lock&eventAge=1.84` |
| Single and its reflection | `event=clear&lines=1&eventAge=0.41` |
| Cascade | `event=cascade&lines=1&eventAge=0.42` |
| Back-to-back | `event=b2b&eventAge=1.44` |
| Peak clear | `event=perfect&locks=6&eventAge=1.28` |
| Late crown | `event=crown&locks=6&eventAge=1.78` |
| Portrait layout | `board=1&event=perfect&locks=6&eventAge=1.27` at 390 × 844 |

For continuous playback use [the event loop](http://localhost:5173/playground.html?effect=solar-eclipse&maxFps=30&demo=1). The [playground effect](../src/playground/effects/solar-eclipse.effect.js) lists the controls for isolating parts, events, flights, weather and quality.

## Verification

- The isolated Chrome DevTools captures reached `__PLAYGROUND_READY__` on WebGPU before the changes moved into the theme. The final set had 23 WebGPU and 20 WebGL2 captures with clean playground consoles. It included the same 17 event frames on each backend, plus checks of portrait play, weather, quality and reduced motion.
- Live solo checks covered 1440 × 810 and 390 × 844. The desktop and phone layouts used the game's actual queue, well and statistics panel. The smaller viewport ran on desktop Chrome.
- A 1280 × 720 High WebGPU playground run covered the 34-second event loop with a 30 FPS cap. It completed without console errors. This check covers continuity on the test machine. It does not establish uncapped performance, a speedup over the original or performance on physical phones.
- All 390 tests in the 15 selected suites passed. They cover the theme, the Blender deformation comparison, generated shaders, registry and lifecycle, camera motion, flashing controls and shared contracts. Type checking, scoped ESLint, the theme lifecycle audit, dependency boundaries and the palette check also passed.
