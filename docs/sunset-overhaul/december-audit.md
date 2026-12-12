# Sunset visual audit · 12 December 2026

[Live solo game](december-solo.webp) · [Perfect clear](december-festival.webp) · [Event gallery](december-events.webp) · [Portrait](december-portrait.webp) · [Minimal on WebGL2](december-fallback.webp)

![The same three scenes before and after the Sunset changes](december-comparison.webp)

## What the captures showed

| Area | Finding | Change |
| --- | --- | --- |
| Sun and sky | The small, flat disc lost its colour against the cloud deck. Heavy clears cast hard, oversized beams. | A larger disc has a warmer rim and a bright centre. It flattens near the horizon. Layers of wind-stretched cirrus and rounded cloud towers catch changing gold, rose and violet light. Rays fade more softly. |
| Moon | At 22:00 the moon had already gone above the lens. Its light on the water was hard to follow. | The moon hangs over the right channel longer, passes above the card, then descends on the left. With no board the whole transit stays in frame. The lit fraction still drives the light in the air and water. |
| Open sea | At a low angle, the sun's path narrowed to a red seam. A strong wave could turn the horizon white. Roughness also pushed the islands' reflections off their feet. | A broad glow surrounds a path of sharp, flickering highlights. Each island has a separate, wave-broken mirror direction. Steep crests catch light and patches of blue-green plankton. Two thin moving fronts leave the water texture visible. |
| Islands and haze | From game distance the shoreline read as a row of dark blocks. | A larger outer cliff, asymmetric near towers and overlapping distant ridges frame the open channels. Lit leaves, reflected sea light, spray at the waterline and distance haze separate rock, foliage and mist. |
| Boat and wildlife | The small boat was easy to miss and its wake disappeared against the sky. | It crosses closer, at lower speed, with a warmer lamp, a brighter rim and a longer wake. The existing gull formations, fishing lights, changing weather and night meteors remain. |
| Lanterns and specks | Low petals disappeared under the swell. Rapid locks in one column stacked lights over one another. | The Blender model has two lifted rings of folded petals around a narrower bud, still 680 triangles. Each lock projects nearby lanterns at touchdown and favours clear water on its side. Distant lamps drift up during quiet spells. Small gold and blue lights move independently above the shore and water. |
| Well and queue | Several pieces shared similar warm hues. Bright skies could show through the top rows. The old preview omitted real score and queue geometry. | Seven more distinct colours, darker plum glass, a coral rim, gold queue highlight and matching score panel. The post pass limits bright light behind the measured card and score panel. The preview uses the shared solo well. |

The hour, weather, cloud drift, lunar phase, boat and lights run on different schedules. The colour of the high clouds also varies across successive sunsets. Play accelerates the cloud drift, strengthens the lanterns and changes the sea's response. Levelling up advances the hour smoothly. No play timing or scoring changed.

## The event sequence

![Fifteen moments in the Sunset playground with the solo preview](december-events.webp)

| Trigger | Visual cue |
| --- | --- |
| Lock and hard drop | A light in the piece colour arcs out of the card and opens into a floating lotus. A hard drop throws a crown of spray above it, with a second expanding ring. |
| One, two and three lines | A single leap, two crossing gold and ice arcs, then three coloured plumes. Successively more lamps take flight. |
| Four lines | Two seven-ray fans break into falling sparks. The shore releases lights across the bay and the low sun gives a brief green rim. |
| Spin and clearing twist | A low, two-armed pinwheel for the spin. A taller double helix over a whirlpool for the clearing twist. |
| Back-to-back | A delayed looping pair follows the clear, with a second wave and two sun dogs. |
| Cascade | Successive waves add a rising staircase of arcs and release more lanterns. |
| Chain and break | A lengthening golden trail and a gathering flock mark a sustained run. Two descending cool trails mark its end. |
| Level up | A travelling curtain of rising lights joins the changing hour and the brightening lanterns. |
| Perfect clear | Two giant lotus flowers open over the water, shedding sparks into their reflections. A wide halo and a full release of lanterns follow. Night adds a meteor shower. |

![A four-line perfect clear in the running game](december-festival.webp)

## Checking the result

The solo captures used the running game, six actual hard drops, a staged four-row gap and one more hard drop through the normal resolver. The in-game clock was held at 17.68 and 18.45 for the two views. The game reported both the four-line clear and perfect clear. The reduced-flashing check returned 0.08 for a unit flash. The gallery uses the playground's board preview.

Run `npm run dev:playground` and open [Sunset](http://localhost:5173/playground.html?effect=sunset&maxFps=30&hud=0&demo=1&board=1). For fixed comparisons, replace `demo=1&board=1` with the parameters below. The comparison frames used 1280 × 720, High and the default seed.

| Frame | Parameters |
| --- | --- |
| [Golden hour](december-bay.webp) | `t=45&locks=6&lift=3&liftAge=4&boat=1&boatRange=100&boatAge=12&flock=7&flockAge=18` |
| [Dusk](december-lotus.webp) | `t=95&hour=18.45&locks=12&event=perfect&eventAge=2.9` |
| [Moonlight](december-moon.webp) | `t=200&hour=22&locks=7&lift=4&liftAge=3` |
| [Night perfect clear](december-night-clear.webp) | `t=235&hour=22&weather=veil&locks=6&lift=2&liftAge=4&event=perfect&eventAge=2.78&board=1&moon=42&antialias=0` at 1536 × 864 |
| [Portrait](december-portrait.webp) | `t=200&hour=21&event=perfect&eventAge=3&board=1&locks=6` at 500 × 876 |
| [Fallback](december-fallback.webp) | `t=76&hour=18.45&event=levelUp&eventAge=1.72&quality=Minimal&forceWebGL=1&antialias=0&locks=6&board=1` at 1152 × 648 |

The picker disc comes from a 1728 × 972 Ultra capture at `t=45&hour=17.78&combo=3&locks=10&lift=5&liftAge=8.5&flock=11&flockAge=18&boat=1&boatRange=100&boatAge=12`. The 522 px square starting at (263, 234) is fitted to the 512 px circular mask. The AVIF uses the project's runtime icon recipe.

## Performance

The new fireflies, event trails and reflected glints share a single instanced draw. Ten reusable event slots share a finite segment budget. A perfect clear draws first, so the flower has priority when effects overlap. The shader skips the star field by day. Reduced motion slows the drift and limits the reach and brightness of the new effects. Reduced flashing also attenuates them.

The playground ran the same live script on the original and revised theme in headless Chrome on NVIDIA Blackwell. These were short samples on a shared machine, with High at 1280 × 720, a 30 fps cap and `demo=1&weather=trade&profile=1&trackTimestamp=1&antialias=0`. The sample windows covered different amounts of the repeating demo. GPU times are sampled render timestamps. They exclude presentation and are not an end-to-end frame rate.

| Measurement | Original | Revised |
| --- | ---: | ---: |
| CPU samples | 854 | 739 |
| CPU median / 95th percentile | 1.7 / 3.2 ms | 1.9 / 4.2 ms |
| GPU samples | 28 | 24 |
| GPU median | 0.436 ms | 0.432 ms |
| Frame interval median / 95th percentile | 33.4 / 37.5 ms | 33.4 / 37.6 ms |
| Longest frame interval | 815 ms | 355 ms |

Both runs had isolated stalls. The typical frame interval held at the cap, with a small increase in CPU time. These checks cover one desktop GPU and its WebGL2 fallback. They do not establish performance on phones or integrated GPUs.
