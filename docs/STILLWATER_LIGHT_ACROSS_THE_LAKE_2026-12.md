# Stillwater • Light across the lake

Visual audit and implementation, 12 December 2026. This continues [The living tarn](STILLWATER_LIVING_TARN_2026-11.md).
The November record describes the existing figures, gestures, weather, event director and mirror.

## What was hard to see

| Area | Finding from the audit | Change |
| --- | --- | --- |
| Lake and sky | The reflection followed the scene well. A flat bright disc in a broad cyan halo made the moon, haze and water almost the same value. | A larger moon has dark seas fixed to its own frame, a pale rim and a narrower halo. The mirror reads the same sky. The path of moonlight breaks into short moving glints. |
| Hills, pines and mist | Distant trees formed regular triangles on a nearly straight slope. Flat bands of mist connected the trunks. | Four layers of hills and individual spruce silhouettes share a mipmapped panorama. The nearest boughs have gaps and edge light. Low mist breaks into drifting wisps. The open channel remains visible. |
| Banks | The bottom corners had few visible pads, the flowers were angular, and the foreground rocks and reeds blended together. | Two groups of pads frame the open water. The pads bob and catch beads of light. Curved petals open around warm centres. The rock edges catch wet highlights and the reeds retain their fine silhouettes. |
| Light and motion | Gameplay wisps could outshine both figures. A whole bank of fireflies could be hard to find at rest. | The spirit casts cool light and the lantern casts amber. Their light reaches nearby surfaces. Fireflies have smaller bright cores and individual halos. The sky has a slowly folding aurora over the existing seven hours, weather and visitors. |
| Figures | They already had expressive Blender rigs, visits, a dance and gifts. Busy play could prevent all of them. A visit counted as seen at the start, even if the player interrupted it. The lantern and the score panel could each cover a face. | The first shared scene gets priority, ordinary locks allow the story to continue, and a completed scene advances it. The troll holds his offered lantern lower. She visits closer to the camera. The two exchange moving lights and their colours mingle on the lake. |
| Solo UI | The score panel hid the meeting in the real game even when the mock board left it visible. The top of the well showed bright effects through falling pieces. | A shorter panel sits higher on landscape screens. The well has deep teal walls, darker glass and warm score accents. Danger and other modes retain their colours. The existing piece colours still identify each piece and its wisp. |

## Following their exchange

The existing story chooses who notices the other first. The first figure sends a light and the
second answers. Their gestures follow the same beat clock. They both rise, and his staff moves
between raising the lantern and offering it to her. As she nears him the long threads curl down
between them. When she shares her light, the lantern keeps a pale cast. The coal she carries
home in a later visit keeps its own warmth.

The threads follow her moving centre and the swinging flame in world space. On a solo board,
the world casts a ray through the open strip below the well to the water. Interpolating bearing
and inverse depth keeps the curve on screen as it passes close to the camera. With multiple boards
or no board the path stays over the middle of the lake. The figures still travel behind the
opaque playfield during a crossing. On a phone the lens shifts to leave room for the lantern.
The view returns to its original projection on resize or disposal.

The seven hours advance at 110 seconds per hour. The weather changes on its own 96-second clock.
The aurora, fireflies, mist, ripples, visits and visitors have separate phases. Long chains and
large clears can take over the figures' attention. They get a pause on the way home, and an
interrupted scene stays eligible after the recent-scene cooldown.

## What to watch for during play

| Event | Visual response |
| --- | --- |
| Lock | A small drop in the piece colour, then a ring and a hovering wisp. |
| Hard drop | A second impact, spray and a short fan of returning droplets. |
| Single | One low crest divides across the lake. |
| Double | Two rose-coloured petals open on each side. |
| Triple | Three taller, staggered shafts lift into the trees. |
| Cascade | Extra wave fronts carry the next shapes higher and turn their tips gold. |
| Turn and twist | A turn stirs a small whirl at the landing point. A scoring twist adds a larger spiral, coloured swell and rising sparks. |
| Combo and break | The figures draw closer, the light paths join and their colours cross. The strands fade as they part. |
| Back-to-back | Both send a pulse at once. The flare and the meeting of the two pulses layer over the scoring event. |
| Four lines | After the hush, two golden fountains rise beside the heart, reflected in the water. |
| Perfect clear | The fountains join in an overhead arch. Pale pillars, aurora and falling stars build on the original clear. |
| Level change | Three arcs sweep around the moving moon as the birds rise, wind crosses the lake and the palette changes. |
| Game over | Separate groups of cool and warm lights drift up as the wisps go home and the lake dims. |

## Reproducing the checks

Run `npm run dev:playground` and open `/playground.html?effect=stillwater&maxFps=30`.
Append one of the following options. Use `&forceWebGL=1` for the compatibility backend,
`&quality=Minimal` for the leanest tier, and `&reduce=1` for reduced motion.

| Options | Check |
| --- | --- |
| `&t=8` | Separation of the moon, pale figure, mirror, mist and far wood |
| `&scene=greet@1&t=4.5&board=1` | A visible exchange below the mock well |
| `&scene=visit@1&t=7.8` | Midway across the lake with the lantern raised |
| `&scene=visit@1&t=13`, `&scene=visit@1&t=20` and `&scene=visit@1&t=28` | Bow, transfer of light and raised hands |
| `&scene=waltz@1&t=18&level=5` | Dance in the rose light |
| `&scene=ember@1&t=26&level=4` | His gift at the water’s edge |
| `&t=18&locks=6&event=clear&lines=3&eventAge=0.95` | Three rising shafts |
| `&t=18&locks=6&event=quad&eventAge=1.35` | Fountains after the hush |
| `&t=18&locks=6&event=perfect&eventAge=1.69` | Arch and reflected light |
| `&t=18&event=levelUp&eventAge=1.6` | Arcs stay centred on the moving moon |
| `&t=18&combo=6&event=gameOver&eventAge=1.45` | Farewell after a chain |
| `&demo=1&profile=1&trackTimestamp=1` | Live, capped frame pacing |

The moving lines share a reusable buffer of at most 32 strips. The world hides the mesh between
events and updates only the occupied range. The existing mirror includes it on tiers that render
the figures' reflections. The leanest tiers retain the sky and far wood reflected in the shader.
Reduced motion shortens the display to fewer strands and suppresses spray trails, the moving
lunar arcs and the final ascent. Reduced flashing scales the added light.

Chrome DevTools captures covered WebGPU and WebGL2, portrait, reduced motion, Minimal, the event
previews and the real solo well. In the solo check, keyboard drops supplied real pieces. The
greeting, visit and perfect-clear effects were cued for repeatable framing. The test in
`stillwater-tarn.test.js` separately runs 155 seconds of ordinary play with a lock every 0.75
seconds and a single every ten locks. It confirms both figures send light, a visit finishes and
the spirit reaches his side without a cue.

One capped High preview at 1440 × 810 on the local NVIDIA GPU recorded 272 frame intervals.
Median 33.3 ms, 95th percentile 34.0 ms, maximum 65.8 ms. The CPU sample had a 2.7 ms 95th percentile.
This is a short local check at 30 FPS. It cannot establish uncapped throughput, the cost on an
integrated GPU or a speedup over the previous version. The device-free shader tests build both
shader languages at High and Minimal. The browser checks also exercise compilation and compositing.
