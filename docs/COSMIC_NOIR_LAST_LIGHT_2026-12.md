# Cosmic Noir · The last lighthouse

Visual audit and implementation, 12 December 2026

![The lantern and galaxy across the black sea](../reports/cosmic-noir-last-light/sweep.webp)

## What the first pass revealed

The two lights framed play well. The empty stretch of water and sky between them gave the falling piece a quiet background. The original theme already had a useful event director, deterministic clocks, a weather system, reduced-resolution light scattering, an opening and closing shutter cage, moving water and a distant answering lamp. Those systems remain the basis of the scene.

| Surface | Finding | Revision |
| --- | --- | --- |
| Station | The lamp often resolved to vertical white bars. The smooth shaft had little scale or separation between materials. | One depth-tested Blender mesh gives the Fresnel optic, shutters, glazing, roof seams, gallery, brackets, ladder, weather vane, masonry and recessed windows separate surfaces. Baked cavity shading supplies detail in the shadows. |
| Beam and lighting | The broad beam softened its contact with the sea. The bright head-on sweep could separate the tower visually from the rocks. | Narrower shafts sweep farther across the water. Light, slats and reflections follow the same turn. The mesh and plinth share a highlight curve for foreground haze. |
| Skerry and surf | A luminous rim flattened the rocks. The spray separated into round puffs and flakes. | Cut facets and wet strata break the silhouette. White water runs down the foot. A sheet stretches from impact to crest, tears in the wind and falls away as mist and ballistic drops. |
| Water | Long smooth streaks smeared the galactic reflection. | Filtered short waves tilt the normals without adding steps to the height search. Bright facets pick up the galaxy, lamp and lightning. |
| Sky | Soft arms blended together. Short, point-like meteor trails lost much of their length inside the sky sphere. | A rotating disc carries dust lanes, strands of light and small stellar clusters beneath a separate twinkling sky. Projecting each meteor onto the view sphere keeps the train visible. |
| Time | Holds between acts were long and the rain appeared in rows. | The clock advances one weather act in 78 seconds, previously 110. Clear air, scud, squall, clearing and fog blend between shorter holds. Levels advance the cycle. Sustained play builds a storm. Wind, cloud layers, rollers and occasional flights of terns move independently. |
| Film | The stock and pieces had warm and cool channels. The four-line negative could bleach the entire frame. | Neutral densities replace tints, including the reel cue. Grain at 24 Hz, black level, highlights and paper response evolve. The flash reverses exposed tones and protects deep shadows. |
| Interface | Purple solo controls competed with the silver print. Bright sweeps reached the spawn area. | Seven greys separate the shapes. The ordinary solo well has a denser backing, thin silver walls, a dark queue and a double rule around the score. Existing danger and special-mode signals retain their own styling. |

[Original scene](../reports/cosmic-noir-last-light/before.webp) · [Revised storm](../reports/cosmic-noir-last-light/rain.webp) · [Live solo stress frame](../reports/cosmic-noir-last-light/solo.webp)

## Event direction

The director still folds simultaneous gameplay messages into one response. The playground can replay the following cues at a fixed age. The event names are case-sensitive.

| Event | Visual response | Playground selection |
| --- | --- | --- |
| Lock | Two low rings and a submerged ember, aimed by the piece position | `event=lock` |
| Hard drop | A fan of displaced water and a third cutting edge | `event=drop` |
| Single | One shell of light and a pulse through the windows | `event=clear&lines=1` |
| Double | Two answering beams from the far station | `event=clear&lines=2` |
| Triple | A meteor trails diagonally overhead | `event=clear&lines=3` |
| Four lines | Brief photographic reversal, four echoes and an immediate breaker | `event=quad` |
| Spin without a clear | One curl and a half-turn of the beam | `event=spin` |
| Twist clear | Twin spirals and a full sweep | `event=twist` |
| Cascade | Lit foam spreads as the echoes widen and draw closer | `event=cascade` |
| Combo | The slats open, the sweep accelerates and the crest brightens. A long chain releases a final wide echo when it breaks. | `event=chain` or `demo=1` |
| Back-to-back | A delayed fork of lightning and its reflection join the two rings | `event=b2b` |
| Perfect clear | An expanding front, two axial jets and a meteor shower accompany a great wave. A late perfect adds the crown without a second reversal. | `event=perfect&eventAge=1.04` |
| Level up | Two film cues, the frame line, an answering lamp and a change of weather and print | `event=levelUp&eventAge=0.49` |
| Game over | The iris closes on the lamp and opens again for a new run | `event=over&eventAge=1.25` |

## Reproducing the review

Use `npm run dev:playground` and [the isolated world](http://localhost:5173/playground.html?effect=cosmic-noir&maxFps=30&t=1.56). Set `t=8.43` for the event comparisons, `t=10.6` for the direct sweep, or `t=13.51` for the crossing. Set `night=0` through `night=4` to hold each weather act. Remove the fixed time and use `demo=1` for the scripted loop. `forceWebGL=1`, `quality=Minimal`, `reduce=1` and `board=1` exercise the fallback, low tier, reduced motion and mock solo mask.

The game captures used actual Space inputs in solo play and triggered the perfect-clear effect with the stack still visible to stress the contrast. The board remains visible for this reason. The gallery's weather and event frames use controlled replay. The 390 × 844 check was a browser viewport on desktop hardware.

The station packs 20,124 vertices and 16,820 triangles into a 429,742-byte asset. Regenerate it with `blender --background --factory-startup --python scripts/blender/cosmic_noir_beacon.py`. The icon uses the scene's icon camera at `t=41.2&icon=1&iconFov=37&quality=Extreme&grain=0`, a circular 512 px output and the repository's AVIF encoder. Motion reduction suppresses the flight and reel roll and holds the expanding nova ring. Flash reduction attenuates the reversal, lightning and nova.

## Validation

The review covered WebGPU and WebGL2, Minimal and High quality, the Extreme icon render, portrait and tablet viewports, the event replays and live solo play. Neither renderer reported a shader validation error. Every pixel in the final solo captures had equal red, green and blue values. The 15 targeted suites passed all 556 tests. Type checking, dependency boundaries and the theme lifecycle audit passed.

The isolated High scene ran at 1590 × 894 in headless Chrome on NVIDIA Blackwell with a 30 fps cap. After a 3.5 second warm-up, a 40.5 second scripted run produced 1,200 frame intervals. The median was 33.3 ms, the 95th percentile was 34.6 ms and the slowest interval was 37.6 ms. The median GPU time across 40 samples was 0.59 ms.

Runs that began measuring after 0.85 seconds occasionally stalled. The longest measured interval was 305 ms, and one run on the final scene reached 197 ms. The cause remains unconfirmed. The warmed result describes this setup only. Cold starts and sustained performance on integrated and mobile GPUs remain to be measured separately.
