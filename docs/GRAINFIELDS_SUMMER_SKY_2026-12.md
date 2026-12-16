# Grainfields under a summer sky

Visual audit and implementation notes, 16 December 2026. The [previous lighting review](GRAINFIELDS_HARVEST_LIGHT_2026-11.md) covers the earlier scene.

## What changed in the view

| What the original captures showed | What to look for now |
|---|---|
| At eight seconds the sun sat in an oval opening. The grey ceiling filled nearly every gap between the mountains and the top of the frame. A patterned patch showed through the cloud. | The eye looks farther up. Tall lobes overlap under the sun and cast into one another. The broad sky openings follow the cloud density. Thin ice clouds drift above them. |
| When the deck closed, the valley lost its colour. At low sun, the haze, field and ridge converged on the same value. | The sky supplies cool fill and the ground returns warm light. A softer scattering limit protects the low ridge. Clouds turn coral at sunset. At night the moon picks out the swaying tips of the barley. |
| The stalks often hid the horses and the broken walls. Near and far wind had much the same texture. | The eye stands 1.77 m above the field. The closer herd has staggered starting positions. Watch for the lead mare looking up, the foal settling beside its mother, then the wake through the ears as the band runs. Smaller ripples move within the longer sweeps. |
| The distant wall of rock looked flat and the castle often merged with the crest. | The track reaches a closer hill with a taller ruin. Broken stones catch the western light. Ribs, snow in the gullies and low mist separate the faces of Lapporten. The amber larches and dark spruce frame the track. Rain behind them respects foreground depth. |
| The flock crossed too low after the camera moved. The opening V was hard to follow against the ridge. | Both routes have more altitude. A rolling lift travels out along the two ranks. The nine-pixel minimum wingspan keeps the distant flock readable. |
| Clear effects blended together near the camera. Some event lighting disappeared after sunset. | Each wind pattern bends the planted grain. Husks take the piece colour and retain a little light after dark. The well, queue and score panel use a dark blue backing and warm edges. The seven piece colours stay unchanged. |

The horse and goose models keep their existing skinning and feather poses. The ruin keeps its original masonry. Changes to their placement, framing, animation and shading restore detail at gameplay distance.

## The trees along the track

The trees at the left edge are Japanese larches. Their exposed sprays turn amber first and their sheltered lower branches retain olive green. The single Ezo spruce beside the track stays green. Its cool tips catch the sky at dusk. The two nearest larch trunks are staggered so the whole group reads as several trees.

The Blender recipes for `larch-grove-c` and `spruce-grove-a` now give the larch a leaning leader and the spruce overlapping boughs, shorter on the exposed side. The distant tree sheet was rebaked with the models. Trunks and needles share a wind bend, with a small delayed motion on individual boughs. The isolated spruce keeps at least 72% of its sprays on the lowest settings.

Near trees project a sample of their actual branches onto the barley and track. The projection uses a fixed region in the two spare channels of the horse shadow texture, with separate sun and contact shade. The branch sample is taken before thinning the foliage, so changing quality leaves shadows in place. This approximation follows the sun over the local plane of the barley. It omits individual needle movements and stops at 180 m from the eye for the trees that cast it.

Inspect the grove with `t=8&look=-67,23,-98,21` and the spruce with `t=8&look=-34,21,-150,10`. For an elevated view of the changing shadow, use `cam=-14,42,-25,-43,12,-114,31` at 43 and 410 seconds.

The theme picker uses a new render of the flock rising over the gate. The source frame uses a transparent circular viewport, 512 × 512 pixels, with `quality=Extreme&t=41&event=levelUp&eventAge=2.2&look=-354,123,-1000,38`. Its AVIF twin and portal palette were baked from the same PNG.

## Cloud and light model

The cloud pass marches through a three-dimensional density field. The base follows the same broad weather and drift as the shadow projection on the fells, trees, horses and field. Above it, shear displaces the tops and overlapping cells give the clouds their shape. Each occupied step samples toward the light for extinction, with a second, more distant shadow sample above Minimal. Direct scattering, a bright rim and cooler diffuse light give depth to the edges.

The 64³ scalar field is packed into a 528 × 528 RG texture with wrapped gutters and neighbouring depth slices paired in the two channels. This keeps uploads compatible with the project's 2D texture requirement. The ray advances with a fixed, nonperiodic-looking pixel offset, and the walk specifies its texture levels explicitly. The terrain uses broad projected shadows, which cost much less than tracing through the volume from every stalk. Small lock lights live in the field and the air. They leave the cloud silhouette intact.

Cloud budgets run from 18 to 52 steps, with early exit in opaque cloud and a scaled render target. Low and Minimal omit fine cirrus and the separate atmospheric pass that draws volumetric shafts and rain. A narrow drawing buffer gets more samples across its short axis, up to half resolution. The cloud pass retains its existing 60 Hz ceiling.

The storm has a separate clock from the sun. Its centre crosses the valley, carrying the rain veil and fine falling streaks with it. Gust travel accumulates through changes in speed. Repeated clears can open the sky before the front passes. The light budget accounts for simultaneous clears, the award glow and the hour of day.

## Gameplay cues

| Trigger | Response |
|---|---|
| Lock and hard drop | A lock lifts coloured petals. A hard drop throws a low crown outward and a taller column of dust above it. |
| One, two and three lines | A curling lane, a divided wind with two banks of husks, then three slanting crests. |
| Cascade and combo | Returning pearly ripples mark a cascade. A growing chain clears the deck, accelerates the gusts and starts the herd running. |
| Spin, twist clear and back-to-back | A low whirl, a climbing two-strand spiral, then interlaced amber sweeps and a burst through the pass. |
| Four lines | Two lanes meet the oncoming gust. Light spreads from the gate across the mountain faces. |
| Perfect clear | An arc of colour forms in the mist with a faint reversed echo. The wind falls away, the flock lifts and seed down rises on both sides. A late award adds the celebration without replaying the clear. |
| Level up, game over and restart | The light advances as geese lift off. At game over the valley fades into dusk with low firefly lights. The next session releases the dusk. |

## Reproducing the review

Run `npm run dev:playground` and open [the opening frame](http://localhost:5173/playground.html?effect=grainfields&hud=0&maxFps=30&t=8). Wait for `window.__PLAYGROUND_READY__` and the authored assets. Try `t=21`, `43`, `95`, `185`, `250`, `301`, `410` and `490` for the moving weather and daylight. For the strongest event set `t=66&event=perfect&eventAge=1.5`. Add `board=1` for a preview or `reduce=1` for reduced motion. The local review in `artifacts/grainfields-review-2026-12-16/index.html` includes the live single-player well and the before-and-after comparisons.

Chrome DevTools captures covered WebGPU and WebGL2, including portrait Minimal, the full quality range across the two backends, and the event sequence. The actual game was also checked in High on WebGPU with three hard drops and a triggered perfect clear. No GPU validation errors or TSL warnings appeared.

Two captures of the same eight-second sky matched at all sampled points. At 1/30 second apart, the 99th percentile change was one or two levels in the 8-bit green channel across the top 200 rows of the 1280 × 720 storm frames. The WebGL2 sunset pair changed by one level at that percentile. These spot checks help catch widespread shimmer. Birds, motes and other moving details can change individual pixels much more.

With the new trees and shadows in place, the 30 fps capped playground on this Windows desktop measured a median frame interval of 33.3 ms for both High WebGPU at 1600 × 900 and Minimal WebGL2 at 390 × 844. Their 95th percentiles were 34.5 ms and 33.8 ms. These are short desktop checks. They do not measure uncapped throughput or performance on a physical phone.
