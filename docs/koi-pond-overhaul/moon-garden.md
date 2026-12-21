# Koi Pond visual audit and comparison

The top row shows the same school at 12 seconds on Jade night, before and after the changes. The bottom row shows the actual solo board during normal play and a scripted four-line clear followed by a perfect-clear crown.

![Pond comparison and solo gameplay](moon-garden.jpg)

## What changed

| Area | Finding | Change |
| --- | --- | --- |
| Koi | Refraction blurred the markings. Blue was easy to miss and the tail moved like a single blade. | Sharper breaks in the red, white and black saddles, stronger blue pigment, scalloped scale glints, ribbed fins and a curling tail. Gold and orange keep their warm silhouettes. |
| Water and depth | A bright uniform cast flattened the drop into deep water. Pebbles stretched up the bank. | An ink-blue basin separates the jade shallows from the playfield. Pebbles follow the slope. Tighter caustics, softer glints and a broken lantern reflection follow the existing wave simulation. |
| Shore | A bare band of green made the rocks look detached. The lantern fell outside the portrait crop. | Rock footprints shade the ground, grass grows through the moss and the maple canopy extends into portrait. The stone lantern, its windows, flame and spill move together on resize. |
| Flowers and air | Pads and lilies had little relief. Most quiet movement stayed near the edges. | Waxy pad edges, beads of water, veined pink petals, larger falling leaves, travelling firefly light and drifting mist. Full flower opening remains a scoring cue. |
| Playfield | Many rewards looked like similar rings behind the board. The default score panel competed with the pond palette. | Aim light and spray into open water beside the live board. Jade walls, a dark well, a warm queue highlight and matching score panel apply to the standard solo board. Danger and special modes retain their own styling. |

## A changing pond

The six existing nights still blend over time and advance with levels. The fireflies gather roughly every 36 seconds. Every 73 seconds three paper lanterns drift down alternating banks. Their changing positions, the school, floating foliage and the slower 90-second lighting cycle keep the scene from resetting together. Harvest moon keeps amber highlights over cool depths.

![Jade, frost, blossom, rose, harvest and rain](moon-garden-nights.jpg)

## Event choreography

| Trigger | Visual cue |
| --- | --- |
| Lock and hard drop | One piece-coloured impact for a lock. A hard drop throws three stones with a forked wake. |
| One, two or three lines | A silver crescent, opposing jade and pearl curls, then a staggered copper, rose and gold fan. |
| Spin and twist clear | A tight pink spiral opens into a three-armed pinwheel on a scoring twist. |
| Back-to-back and cascade | Interlocking gold and rose loops mark consecutive difficult clears. Later cascade waves add travelling crests on the opposite bank. |
| Combo and release | Paired currents gather around the school. Long chains wake the dragon. A widening gold curl follows the release. |
| Four lines | A pause, two breaking waves, leaping koi and a jade dragon rising into the open left side. |
| Crown and perfect clear | Two nine-petal flowers unfold. When a crown follows a four-line clear, the petals open after the breakers. |
| Level up and game over | Eight lanterns light the water in pairs on level-up. A final gold spiral settles into the lily nearest the stone lantern at game over. |

![Sixteen gameplay cues shown without the board](moon-garden-events.jpg)

## Verification

- Reproduce in the playground with `?effect=koi-pond&maxFps=30&t=19&event=perfect&eventAge=3&hud=0`. Add `&board=1` for the mock board. The six night captures use times 12, 98, 184, 274, 366 and 459 seconds.
- Checked Chrome WebGPU and WebGL2, including Minimal, reduced motion and a 390 × 844 portrait viewport. The solo captures used High at 1440 × 900. Portrait was emulated on desktop.
- A 20-second High playground demo at 1280 × 800 on NVIDIA Blackwell with a 30 fps cap recorded 576 frame intervals. Median interval was 34.4 ms and the 95th percentile was 38.1 ms. CPU time was 2.3 ms median and 3.0 ms at the 95th percentile. This measures capped desktop pacing only.
- Meshes use the game's existing Three.js geometry and shaders so fins, crests and lanterns follow the live simulation. Light strokes use a fixed pool of up to 2,304 instances with fewer on Minimal and Low. Both new draws submit zero instances while idle. Reduced motion suppresses the new moving strokes and lanterns. Flash intensity scales the strokes.
- Run `npx vitest run tests/unit/koi-pond` for the pond suite, including event selection, open-water placement, rapid drops, deterministic replay, lantern handover and portrait resizing.
