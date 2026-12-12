# Winter · Fox fires over the lake

Visual audit and revision, 12 December 2026. This builds on the [original Winter overhaul](WINTER_FOX_FIRES_OVERHAUL_2026-10.md). The reference frame is the normal solo game at 1440 × 810. The centre has to accommodate a dark well, a queue and a score panel. The two open areas either side carry the landscape and the bigger reactions.

## What changed

| Scene | Finding in the original frames | Revision |
| --- | --- | --- |
| Spruces and forest | The immense weight of snow and the bowed tree silhouettes worked. In shadow some branches merged into smooth blue columns. The distant wood had almost the same value as the foreground. | Keep the snow ghosts, sway, wind and snow dumps. Root small fans of tapering needles in the dark underside of the larger boughs, using the same mesh and motion. Separate the distant wood into darker masses with pale caps behind the mist. |
| Terrain | The high peaks read as a few striped triangles. Fine horizontal texture overwhelmed the rounded shoulders of the fells. | Soften the nearer ridges and give the high summits crags, snow faces and recessed valleys. Two groups flank the centre. The light on each face changes with the hour. |
| Lake | The broad white highlight erased the bear. Straight narrow streaks across the ice sometimes read as scan lines. | Break the lake into dark blue ice, patches of windblown snow, coloured reflections, a narrow moon path and fine fractures that catch light during surges. The reflected aurora is evaluated only on bare ice, at the tiers that use it. |
| Snow and shadows | Far sparkles competed with snow in the air. Contact with the surface was hard to follow as the fox turned or jumped. | Vary the reflected colour across the snow, ease the surface relief, soften cast shadows under cloud, roll off remote glitter and orient the fox's contact shade along its body. The contact fades as the paws lift. |
| Animals | The rigs, gait changes and reactions were worth keeping. The lighter coat lost detail and a visiting fox left no trail. | Retain the skinned foxes, bear and cub. Refine the coats and eye highlights, add pads and toes to prints, track the visitor and give the cub its own contact shadow. On exhalation the adult bear and resting fox can release a small wisp from the posed head, using the existing powder pool. |
| Sky | The cool mint wash flattened the first hour. The moon lost its relief at peak brightness and could disappear behind a narrow board. | Deepen the zenith, warm the low light, fold fine pleats into the curtains and reserve contrast for the moon. A 96.2% lit face keeps crater shadows near the limb. On narrow screens the layout search can choose a smaller disc above the queue. |
| Weather | Large white dots and an even mist band gave too little depth. | Tumble six-sided crystals through the nearer flakes, keep a fine layer in the distance and break up the shore mist at two scales. Wind, ground drift and tree motion still use the same weather. |
| Interface | Heavy pulsing and wide halos flattened adjacent pieces. Winter had no dedicated solo wall treatment. | Keep all seven piece colours. Tighten glow and shimmer, give the ordinary solo well a green edge and use pale ice for the queue and ledger. Danger and other mode styles keep their own colours. Refresh the circular icon directly from the game. |

### How the light moves

Five hours turn every 96 seconds, five weather states every 82 seconds and six aurora forms every 64 seconds. These existing clocks overlap. The new pleats travel at different speeds along each sheet. Reflections, snow fill, fog and the mountains take the changing colours. A clear speeds the display up, sustained play deepens the night and the next level can turn the hour early. The same hour can return in clear air, a flurry or an ice haze. Animals can be walking, resting, interacting or responding to the board.

## Event cues

| Trigger | What to look for |
| --- | --- |
| Lock | Piece-coloured sparks leave the correct side at the height of the landing. A powder ring reaches the fox. |
| Hard drop | A second ring, a powder crown and four fast frost shoots on the landing side. |
| Single, double, triple | The rows send out light and snow. One slender frost stem, a fork of two, then a wider three-stem fan grows at each edge. |
| Cascade | Successive waves add a climbing sequence of small gold stars. |
| Spin without a clear | A low, single ribbon winds up beside the well. |
| Clearing twist | Two taller streams of snow twist together. The sky turns above them and the fox twirls. |
| Back-to-back | Gold arcs and two bright points appear at the moon, with a brighter pillar on a continuing run. |
| Combo and release | More curtains wake, the wind picks up and the fox runs faster. The light dips on release. |
| Four lines | A brief hush, a pounce, falling snow from the trees and a luminous fox trailing two colours across the sky. |
| Perfect clear | Two large ice flowers open in stages. The fox, converging sky rays, pillars, lake and snow light together. A delayed perfect-clear notification layers over the clear already in progress. |
| Level | A shower of nine warm and cool meteors fans out from one point. The fox looks up, the bear scents the air and the hour shifts. |
| Game over | Frost creeps into the lower corners while the curtains sink and the animals settle. |

## Rendering and reproduction

- The [Blender bake](../scripts/blender/winter_range.py) uses a ridged height field, light visibility and an angular projection. Its 2560 × 320 RGB map stores lighting and coverage. It loads alongside the existing bakes. A missing map leaves the nearer fells visible. The bake does not modify the artist's scene.
- The near spruces share the original instanced draws. Lower tiers skip the needle fans. All frost drawings share one fixed buffer of 384 or 768 strokes. After melting it returns to one invisible prewarmed instance. Reduced motion suppresses the vortex and breath wisps and softens the frost. Reduce flashing attenuates the hush and frost bursts.
- Run `npm run dev:playground` and open [Winter](http://localhost:5173/playground.html?effect=winter&maxFps=30&hud=0&t=12). Append one set of parameters below. The mock panels in `board=1` are for composition. Use a single-player game for the actual UI.

| View | Extra parameters, replacing `t=12` |
| --- | --- |
| Clear curtains | `t=20&weather=clear&form=curtains&foxAct=Sit&foxActAge=2.8` |
| Ice haze and cub | `t=22&weather=ice-haze&bearCast=family&bearCubDo=Look&bearAt=1.5&foxAct=Sit&foxActAge=2.5` |
| Cascade | `t=17&event=cascade&eventAge=0.59&board=1` |
| Moon response | `t=19&event=b2b&eventAge=0.75` |
| Perfect clear | `t=19&event=perfect&eventAge=2.4&weather=clear` |
| Meteor shower | `t=218&event=levelUp&eventLevel=5&eventAge=1.15&weather=clear` |
| Continuous play | `demo=1` without fixed time |
| Picker icon | `t=20&still=1&level=5&weather=clear&form=curtains&event=quad&lines=4&eventAge=4.92&icon=1&iconFov=46&iconYaw=-0.22&iconPitch=0.102` |

For the icon, capture at 1024 × 1024 on High, crop the middle 984 px square, resize to 512 px and reuse the disc alpha. Run `node scripts/bake-theme-icon-runtime.mjs --sharp=<folder> winter` to encode the AVIF and update the manifest.

## Verification

The 12 December review used isolated Chrome DevTools captures of the Winter playground and the real solo mode. The comparison uses the same camera and the same 12-second frame on both sides. The live game received six keyboard hard drops. The staged triple and perfect-clear reactions were then triggered on that same board to check legibility, so the stack and line counter stay in place in those two images.

- WebGPU and WebGL2 rendered the world and event effects. The review included Minimal, reduced motion, a narrow portrait with the mock board, a portrait without panels, all four line counts, lock, drop, spin, twist, cascade, back-to-back, combo, perfect clear, level and game over. No Winter shader validation errors appeared in the successful captures.
- A High WebGPU playground sample on NVIDIA Blackwell used `demo=1&profile=1&trackTimestamp=1&maxFps=30` at 1280 × 720. After warm-up, 11 seconds yielded 330 CPU samples. CPU time was 1.9 ms median and 2.9 ms at p95. Frame intervals were 33.3 ms median and 34.0 ms at p95. The 11 GPU timestamp samples had a 0.60 ms median. This is a capped, single-machine development check. Higher rates, sustained thermal behaviour and mobile hardware remain unmeasured.
- The 26 targeted test files passed, including the Winter suite, the theme icon runtime, lifecycle, state, URL catalogue, camera and reduced-flashing checks. The new cases cover near-tree bounds, layout, overlapping ice flowers, pool retirement, replay and the range sampler in the two shader builders.
