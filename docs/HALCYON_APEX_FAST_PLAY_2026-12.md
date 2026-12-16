# Halcyon Apex during fast play

12 December 2026 · [Earlier design and implementation notes](HALCYON_APEX_VISUAL_OVERHAUL_2026-10.md)

The original scene has a strong composition. The causeway leads to the temple on the left,
the floating crystal balances it on the right, and their reflections leave space for the board.
During a long chain, white water and broad halos erased the darks that made this composition work.

| Ten-wave cascade before | Same sequence and clock after |
| --- | --- |
| ![Bright wave fronts flatten the lagoon](halcyon-apex-overhaul/dec-cascade-before.jpg) | ![Distinct amber and blue crests with a crossing formation](halcyon-apex-overhaul/dec-cascade.jpg) |

## What changed

- **Overlapping light.** Limiting the fading glow still let the fronts of several waves add together
  before bloom. The water, masonry and crystal paths now limit the combined light while keeping its hue.
  The bloom threshold follows exposure. Narrow crests and smaller droplets leave the reflection visible.
- **Depth and colour.** The sun and horizon had been getting brighter along with the action.
  Warm coral clouds, a clearer ringed planet, dark teal water and cooler crystal facets give the
  coloured effects room. The low island, its canopy and the portrait framing were adjusted.
- **Temple and crystals.** The plain gate is now a recessed diamond motif. Gold terrace inlays follow
  the pace of play. Bands with travelling diamond lights orbit the two crystals, pass behind the facets
  and reflect in the lagoon. Up to eight bands share one instanced draw per view.
- **Board and UI.** The backdrop quiets behind the live board and stats rectangles. Camera kicks,
  piece glows and trails are softer. The seven piece colours, shared interface and game rules are unchanged.
  Reduce Flashing attenuates the light response. Reduced motion also calms the orbits and traffic.

![Scripted perfect clear following a cascade in the real single-player layout](halcyon-apex-overhaul/dec-in-game.jpg)

## Flight

The distant ships often followed similar lanes. Short sessions also started with the same pass.
The Blender source now generates nine hulls, including a four-sailed solar clipper, a split-tip
manta, a glass capsule and a swift with swept canards. A single instanced hull draw uses the indices
of just the hull types in flight. Its index buffer changes when that set changes.

![Clipper, spiralling escorts, crossing pairs, manta, skimming swifts and flotilla](halcyon-apex-overhaul/dec-fleet.jpg)

The five new routes are a distant flotilla, two spiralling escorts, opposing pairs at different
depths, a banking clipper and a staggered climbing turn. Across all 26 scheduled routes, the three
distances have independent clocks, speeds and scales. A live visit draws a seed. Captures use zero.
Quiet slots leave the next route in the shuffle. A sweep of 80 seeds, 50 slots per stream and both
motion settings produced 22,008 flights with zero immediate route repeats within a stream.
The near and middle streams also had no overlapping scheduled flights in that sweep.
Long distant flights can share the horizon. Called formations respond separately to play.

## Event review

Run `npm run dev:playground` and open the [ten-wave capture](http://localhost:5173/playground.html?effect=halcyon-apex&t=40&sequence=cascade-10&eventAge=3.38&hud=0&maxFps=30).
Change `sequence` and `eventAge` using the table. These are the Serenity scripts replayed through
the theme's event director. A standalone spin can be checked with `event=spin&eventAge=0.56`
in place of the sequence. It creates a smaller swirl than a clearing twist.

| Sequence | Seconds | Visual cue |
| --- | ---: | --- |
| `lock` | 0.18 | Piece-coloured ring and a wisp from the landing column |
| `hard-drop` | 0.26 | Second impact ring and jets of spray |
| `single` | 0.23 | A single arc in the current causeway colour |
| `double` | 0.35 | Two lapis crests and paired orbits |
| `triple` | 0.40 | A fan of three bands and rose waves |
| `quad` | 1.75 | A brief hush, gold beacons, a prism and a five-ship split |
| `cascade-3` | 0.94 | Ice-blue water and a second orbital band |
| `cascade-6` | 2.03 | Violet crests, a third band and the call for a crossing |
| `cascade-10` | 3.38 | Amber crests, a fourth band and two pairs crossing the lagoon |
| `combo` | 3.20 | Shards rise and the orbital bands accumulate |
| `b2b` | 3.45 | Paired pillars and opposing gold and coloured bands |
| `twist` | 0.58 | Two-armed violet spiral at the landing point and a helix above |
| `perfect-clear` | 1.32 | A nine-petal sky rose and a full set of coloured orbits |
| `level-up` | 1.30 | Clouds advance, the hour changes and the bands lift |
| `rush` | 5.53 | Fast successive landings and a chase of light along the temple |
| `fever` | 7.65 | Gold inlays and sustained multicoloured orbits over deep water |

[All 16 captures](halcyon-apex-overhaul/dec-events.jpg) · [Perfect clear at full size](halcyon-apex-overhaul/dec-perfect-clear.jpg)

## Measurements and limits

High, WebGPU, 1152 × 648, pixel ratio 1, `t=40`, no board. The figures are the share of pixels
with display luma `0.2126 R + 0.7152 G + 0.0722 B >= 230` in the original 8-bit PNG captures.
They describe sampled frames. They do not measure display luminance or establish flash safety.
The new flight schedule can place different ships at the same clock time.

| Capture | Before | After |
| --- | ---: | ---: |
| Idle dawn | 2.86% | 0.11% |
| Cascade 10 at 3.38 s | 18.68% | 0.14% |
| Rush at 5.53 s | 12.90% | 0.18% |
| Fever at 7.65 s | 16.21% | 0.17% |
| Fever at 9.62 s | 6.40% | 0.11% |

A 17.8-second isolated live demo ran on an NVIDIA Blackwell GPU at High, 1440 × 900,
pixel ratio 1 and a 30 fps cap. The median delivered frame interval was 33.3 ms and the
95th percentile was 34.3 ms. CPU frame work measured 2.1 ms median and 2.8 ms at the 95th
percentile. This run covers one desktop and a capped theme preview. The WebGL2 fallback,
Minimal tier, portrait viewport and reduced motion were checked visually. The single-player
capture used real piece drops and scripted clear events, so the score reflects only the drops.

## Clouds · 16 December 2026

The sky used to flatten into streaks near the mountains. Two banks of cumulus now move at
different speeds beneath high cirrus. The tallest cloud starts between the temple and the
solo board. The banks thin during chains and stay low near the sun and the ringed planet.
The lagoon reflects the same sky on Medium and above.

![Before on the left and after on the right, at dawn, blue hour and during the ten-wave cascade](halcyon-apex-overhaul/dec-clouds.jpg)

The noise worker also builds a 1024 × 160 RGBA8 texture (640 KiB) with the cloud edge,
depth and lighting from either side. Each world creates its own texture from the session's
shared bytes. The existing sky draw uses 11 texture samples on High, up from 6. Minimal uses
3 samples and draws only the near banks.

In the matched [cascade frame](http://localhost:5173/playground.html?effect=halcyon-apex&t=40&sequence=cascade-10&eventAge=3.38&hud=0&maxFps=30)
the share of pixels at or above the same luma threshold fell from 0.140% to 0.037%.
Mean luma went from 113.38 to 113.30 out of 255. In a separate 15-second WebGPU demo
on the same desktop class at High, 1440 × 900 and a 30 fps cap, frame intervals measured
33.3 ms median and 34.4 ms at the 95th percentile.
