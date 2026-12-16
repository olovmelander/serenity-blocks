# Odyssey visual review, 16 December 2026

See the [handover](ODYSSEY_HANDOVER_2026-12-16.md) for current behavior and release checks.
Links into `../artifacts/` open local review captures on the development machine.
The game uses the artwork in `public/assets/odyssey/` independently of those viewers.

## What the camera shows on 8594bba2d

Eight independent boots of the real map, one per chapter with the opening sweep disabled, at
1280 × 800, scale 1, High, Chrome WebGPU, 30 fps. A temporary profile opens in that chapter.
One card view each, then the board's own reveal seat for every orb with the UI hidden, then
follow views on both sides of each handover. The ending uses the game's chart with all orbs
completed and its clock pinned. The stills show framing and layering. A jump to a station
doesn't reproduce the clocks of a ride, especially the breach spray and the fold's doors,
which have their own time to settle. Progress below is the original rail parameter.

| Place | Keep | Where it loses impact |
| --- | --- | --- |
| 1 · 1–5 | The view down, the scale of the basalt pillars and vaulted wall, the contrasting gold steam and blue water, six smokers and their rising bubbles. | The skin of the lake reads as a smooth red sheet with bright contour lines. The fall mouths, fountains and moving plate have good timing but little relief between the lines. The dim shelf of the shaft is almost the same rust everywhere. The sparks and embers are clearest against its pockets of black. Keep those. |
| 2 · 6–10 | The blue-black floor, the distinctive coral arch, fans, kelp on stone, pulses of the jellies and the shafts. The whale, shark, manta and schooling turns make the scale legible. | Looking up at .092–.116 there is little separation between the schools and the blue. The top goes quite flat turquoise. At .137 the ribbon looks like a cut through the water. Snell's window itself has a good mountain and sky. At .14 the jets and lens drops frame the island. Dolphins carry the motion on into 11–14. |
| 3 · 11–18 | Beach, shoal colour, morning clouds, double bow at .209, the dark side of the tarn, the grove of blossom against conifers. The meadows have a strong succession of gulls, butterflies, petals, deer, horses, swans and swallows. | The camera repeats the same view to the north. At 14–18 the crest is cut and much of the bow is past the card. The meadow in shade goes very dark against the white sky. Keep some low close-ups for the animals and water. |
| 4 · 19–26 | The travelling shade and the lift of birds, mist in the hollows, conifers, rock ribs and cool snow in warm afternoon light. .30 looking across the valley is a highlight. | The meadow gives way to a wall of green in the close-ups. The ibex shelf and the eagle above it need separate views. The summit is almost never in the seated frame. Mist and the warmer key do more to distinguish this hour on the rail than at rest. |
| 5 · 27–34 | Summit gusts, lenticular caps, the half moon, low pink light and climbing shadow, sparse first stars and meteors. The long reach over the cloud sea is worth the climb. | At 27–32 the eye keeps the mountain directly behind the glass. Little of the sky gets into the early frames. The violet rock largely merges with the dusk. The view above the cloud deck could do more with that last band of light before orbit. |
| 6 · 35–48 | The weather relief, auroral curtains and lights on Earth, the fixed giant with its moving moons, comet, spiral with novas and the uninterrupted view into the waking hole. | 35 opens on a string of orbs in nearly black sky. 36 looks back at the rim, but the Earth and early nebula have little overlap at 37–39. Preserve the clean space and motion of the stars. A change to the backdrop must leave the held 39–48 framing and the single hanging lens alone. |
| 7 · 49–56 | The disc passing overhead, last starlight, tide, cradle, lattice, nave, flock, stairs, jewel and paint, then the hall that becomes a street. | The closing ring gets very small against nearly black space. White lines on the nearer faces of the rotating hypercubes cross the worlds and their locks. A fast seek shows the *preceding* room until the door opens. Judge settled rooms with time for the transition. |
| 8 · 57–60 | Framing through the hall, bevels of light on the towers, signs and screens, Retrosun, moving traffic in the wet boulevard, showers, skybridges, trains, lanterns, searchlights, wheel and the change in lit floors at ignition. | The tower reads as an unlit cutout at the far end of the street early on. The raised eye leaves some fireworks and the top of the star chart above the picture. Near the end the lanterns and bright sky compete. The early and late city deserve different light. |

The ribbon already changes from living basalt to caustics, silk, ice, a cloud thread,
stardust, coloured streaks and a segmented neon line. The drawn centre can read as a
flat rod, particularly in front of the lake and on bright ground. At the frontier the
spark is largely tucked inside the orb. The path is correctly keyed to real orb positions
and blends over the seams. The shared glass has a good world window, etched lock and star
count. The wide halo can wash a bright world out and the selected rim is hard to separate
from the completed one. No evidence that moving any orb would help more than composing
the view from it.

## Priorities before editing

1. Recover the views in 2–5. Repair the visible break at the surface and vary the close-ups
   where one composition repeats. Keep the low views of the animals, the day-turn crossing,
   the true crest and the air-to-orbit handover.
2. Stage the largest moments. Carry colour through the last ring of the dive, protect the
   orb inside each cube and frame the city's ignition, night and sunrise as separate beats.
3. Give the worlds more depth and motion between landmarks. Work with the existing clocks
   and materials, first the lake and the ocean, then the morning, afternoon and evening,
   orbit and the night city. Keep changing light local and slow.
4. Finish the common material work. Keep the route and progression, protect silhouettes
   and improve the light leading the eye to the next orb.

Implementation order follows the rail, then the common materials. Keep the opening sweep,
the locked previews, the panel's free frame, the golden steam, world-space wildlife,
the clear double rainbow, green mountain forest, both drawn lakes, the long space and
fold rides, the held hero view, and the wheel's sign ordering. No river, hanging willows,
weather veil, camera escorts, new passages or changes to levels. See ADRs 0007, 0016,
0017, 0021 and 0022, the November journey, sea, mountain, visual and land records,
and the December performance audit. The 400 fps measure is deferred by request on Balanced.

## What changed in the first pass

### 1 · Earth Core

The camera at 1 now looks across plates that cool to dark flakes between the hot joins.
The thinnest flakes show fire underneath. The plate width follows the signed flow field
and the skin reuses the fine octave of the existing lake noise. Eye distance, reflected
light and heat shimmer now use the world position of the displaced surface. The old
calculation mixed the local height of the lake with the world height of the camera.
The ripples from bursting blisters fade inside their cells. The falls have strands of
different temperatures, and light runs up the shaft's cracks. Kept the timed fountains,
the silhouette of the pillars, the embers, steam opening and smokers.

### 2 · Deep Ocean

Light travels across the living rock and pools on the floor. The sand darkens at coral
bases and both feet of the arch. Small patches of cold light on the bed stay in place as
a brighter tide moves over them. The kelp, jellies and passing animals keep their paths.

The rim of the window above catches broken light. At .133–.1368 the wet thread meets a
moving reflection. The world receives the actual intersection and slope of the ribbon
at sea level once when it is built. It can follow the swell without searching the path
per frame. At .137 the near underside used to leave the depth buffer open, which let
a second wave overwrite it everywhere except across the opaque path. The underside now
writes depth. The surface seen from above still leaves room for life in the water.
The burst's film drains from the glass, beads catch two colours of light, and the lens
effect stays aligned when the card shifts the view.

### 3–5 · One climb

The island has one set of close-up directions shared by opening a save and selecting an orb.
The route, orbit controls, points of interest and travel times are unchanged.

- **Morning.** Look along the water at 12 and up from the beach at 13. At 14 the crest
  and both bows are in frame. Keep the low view of horses, the tarn and the birds.
  Light moves across the grass tips. Sun breaks and softer shadows separate the grove
  and the meadow, with the original weather clock and clear sky.
- **Afternoon.** Lift the view in stages at 21–23. Leave 24 low. Shadows move over the
  valley as before. Mist in the hollows drifts and changes colour in the light. The steep
  snow breaks over ridges, darker ledges describe the stone, and afternoon warms the high
  faces. The land seen through the sea uses the same exposed ridges.
- **Evening.** The views move around the windward shoulder and over the cloud tops.
  Light on the caps, rays and snow gusts follows the wind. Stronger rose light separates
  the rock from the sky. The moon eases in with its halo and earthshine, and the shooting
  stars carry warm heads and cold tails. Kept the existing cloud sea, long ascent and
  gradual handover to the orbital Earth.

### 6 · Space

Orb 35 turns toward the Earth beneath the climb. The look back at 36 and the held
composition from 39–48 stay in place. Coastal lights shine into thin cloud, and the
highest folds in the aurora lift with the substorm. Blue knots and a copper edge
separate the comet's trails. The nova lights an expanding shell within its existing
brightness envelope. Filaments warm as the hole wakes. The giant, its moons and the
single lens that carries into the plunge keep their places.

### 7 · Black Hole

The closing ring gathers the last warm light before giving way to the fold. Each
opening bends the image as it passes. All eight rooms keep their own shapes and clocks.
The edges of the rotating cubes now recede over the glass. Light falls off across the
depth of each cube. Previously the last one had almost gone on arrival at 56. It now
holds through the paint room and fades from local .862 to .885, clear of the hall at
.907. The view through the mouth retains the real city beyond it.

### 8 · Urban Dreams

Rain breaks up the reflected signs, and the wettest patches pick up more of the passing
lights. The spire has a sunset edge and reflected haze at the foot. The ignition travels
once up the whole tower and mast. Previously its height came from the UV on each face
and restarted on each tier. Keep the existing ignition of the windows, the traffic and
the wheel's drawing order. The lower fireworks and repositioned star chart frame the
mast in the raised view. Light returns to the cloud bases, and the lanterns soften as the
sun takes over.

### Shared glass and path

The same glass catches a crescent of the local accent colour opposite its reflection.
The tighter halo keeps detail in the preview. The selected ring is finer. The lock and
award stars have a dark edge, and the window uses the camera's up direction to keep the
lock upright through the bank into the hall. Complete still shows stars, open shows the
world in full colour, and a lock still leaves the world visible behind it.

The path retains its eight chapter treatments, chapter blends, visibility limits and progression.
A darker shoulder and a second glint give it relief up close. The brightest part of the
frontier gathers just **before** the orb instead of disappearing inside the glass.
Underwater it narrows close to the eye and picks up the gold of the beach at the crossing.
No changes to the route, orb coordinates, creatures' paths, levels or level design.
The existing sculpt and models stayed in place. The problems visible here were in light,
materials, timing, occlusion and viewing direction.

## Checking the first pass

- **135 matched locations.** The same independent chapter captures as the audit,
  including all 60 stops, eight views with the card, follow views through the seams
  and first light at 2, 9, 18, 30, 46 and 65 seconds. High, WebGPU, 1280 × 800.
  Weather, animal positions and animation phases vary across boots. The revised fold
  captures wait longer at each stop for its door to finish. A change of room after
  a fast seek can otherwise look like a different room was authored there.
- **Moving camera.** Additional short runs through the seven handovers and the spire
  ignition, each in its own chapter session. These use the game's travel function, with
  the duration extended to sample the transitions. The local review folder
  `artifacts/odyssey-visual-review-2026-12-16/` has a stand-alone `index.html`.
  It loads only the selected view and includes 156 extra frames from those runs.
  This folder is local and excluded from version control.
- **Playground.** Checked the isolated effects on WebGPU before use, with selected
  WebGL2 and low-quality checks of the vent, sea and fold. Examples with a fixed clock
  follow below. No WebGPU validation errors in the final chapter runs.
- **Regression checks.** All 4,040 tests in the 331 Odyssey and Earth Core test files
  passed. The new cases check the close-ups on reveal and click, bird visibility from
  the revised directions, light around the reef, alignment through the swell, water
  depth across the two passes, and the final cube. Both WGSL and GLSL still generate
  matching shader text for the two water passes. Production Vite build and boot
  closure passed using an isolated output directory. Vite reported large chunks.
  ESLint reports two existing nested ternaries in `OdysseyBoardController.js`
  (backend reporting and the fast-start sampling count), confirmed against the base.
- **Limits.** This is sampled visual coverage at a capture cap of 30 fps. It cannot
  establish frame-by-frame continuity at every travel speed, hardware, aspect ratio
  or accessibility setting. The uncapped High performance check was deferred. The new
  shading lives on the existing geometry and passes. No new full-screen pass, asset
  download or scene draw was added for the changes.

| Playground effect | Parameters after `&orbit=0&maxFps=30` | Inspect |
| --- | --- | --- |
| `odyssey-sea-vent` | `&pose=lake&p=.018&t=9` | Cooling skin and joins |
| `odyssey-world` | `&p=.133&eye=-14.83,279.34,-6.48&at=-58.77,327.13,-82.54&fov=58&t=8` | Reflection on the underside, without the board |
| `odyssey-world` | `&p=.14&eye=-18,292,-12&at=-52,308,-70&breachAge=.28&t=9` | Spray and film |
| `odyssey-world` | `&seat=13&t=12` | Island view without the orb. Try 23, 30 or 33 |
| `ch7-fold-places` | `&place=6&cage=1&local=.861&t=19` | Last cube before the hall |
| `odyssey-orb-design` | `&bg=space&sel=0&roll=68&dist=16&t=7` | States through a bank |

## Second review and rebuild order

The first pass covered all eight chapters. Coverage was more thorough than the
art changes. For example, repainting the water and lighting the deep colonies left a
row of nearly identical tapered rocks behind the whale shark. Most stops were shown
without their cards, so the first review understated how much of a view the interface
can occupy. The eight-place fold received common lighting and transition work. Each
place still needs its own review in motion.

The local companion `artifacts/odyssey-visual-review-2026-12-16/art-direction.html`
marks two frames per chapter from that first revision. Each point describes something
visible and a proposed change. The frames stay dated to that version for comparison.

### Priorities by likely visual impact

| Order | Area | Work to judge in the player’s view |
| --- | --- | --- |
| 1 | Deep Ocean | Rebuild the seamount and canopy. Then separate near and distant shoals at .092, carry a glint across a turning school, and test the jelly against darker water. Look for an animal reveal on the way to the surface without steering it toward the camera. |
| 2 | Earth Core | Give the falls a broken surface and connect the impact, crust and reflected light. Find the gold steam’s edges in the shaft. Check that the last pulse of heat reads through the six vent silhouettes in both directions. |
| 3 | Surface World | Break the straight beach edge with low dunes, rocks and pockets of wet sand. Separate the depth of the blossom crowns, let wind travel across uneven meadow groups, and frame the deer and horses beside the orb. Preserve the clear double rainbow and both lakes. |
| 4 | Mountains | Break long rock and snow joins with ledges and gullies. Use the crossing shadow to separate the ibex from the shelf and hold the last warm ridge as the eagle crosses. Look back at the tarn and ahead to the crest. |
| 5 | Sky | Check the hard horizon line. Use wind and rim light to distinguish the closest caps from the sea of cloud. Separate the summit silhouette from the ribbon and let the last lit edges lead into the orbital curve. |
| 6 | Space | At 37–38, keep weather and the night edge of Earth legible during the quiet climb. Stage moon shadows and the comet against the rings. Preserve the held 39–48 framing, the fixed giant and the single lens into the dive. |
| 7 | Black Hole | Time the last ring against the first doorway at normal speed. Give all eight places a separate composition and event. Start with the foreground steps and the bright edge behind the cube. Test each doorway in reverse. |
| 8 | Urban Dreams | Give the traffic mass between the lights, vary the roofline and bridge silhouettes, and carry the spire’s ignition onto train windows and wet road. Protect the last stars against the brightening sky. Keep the wheel’s drawing order. |
| 9 | Glass, path and board | Recheck the award star at 2, the bunching of future orbs from orbit, and awards in the dive. Test locked, open and completed states with the card present in dark and bright views. The previous card can remain while the next chapter’s name appears. Review that handover separately before changing selection timing. |

For each chapter, start with the weakest still and the weakest stretch of motion.
Try a different silhouette, composition or light source when the existing one limits
the view. Compare the same camera, card and progression state. Hold the scene long
enough to see a change in the world, then travel into and out of it at the usual
speed. Check the neighbouring side of each seam, especially in the continuous
island. Keep each capture session to one chapter and its boundaries. Test any shared
change in separate chapter sessions. Track regressions in board readability as well
as gains in the scenery.

### First rebuild · Deep Ocean, the climb past the reef

The new comparison is `artifacts/odyssey-visual-review-2026-12-16/reef.html`.
Start with 10 for silhouette, 9 for depth and 8 for the darker approach. Both sides
use a frontier of 10. The left side is the end of the first pass.

- Blender 5.3 built the broad crown and three families of fractured rock from
  intersecting spines. The script `scripts/blender/odyssey/odyssey_reef.py` joins
  and erodes the forms, simplifies them and casts short rays for local sky
  visibility. Running it twice produced the same packed mesh file. The world
  worker places these shapes on the existing slope. Coral and kelp roots follow
  actual triangles. A point above a gap moves to the upper lip.
- Fluted coral grows in groups on exposed ledges. Different shelter depths
  break up the kelp canopy. The stems bow, the blades curl and light moves along
  them with the swell. Some existing shafts pick out gaps either side of the crown.
  The deeper arch, needle and animal routes stay in place.
- The seabed takes soft shadows along the refracted sun. Their strength falls with
  depth. The first attempt made dark marks beneath buried stones. The final version
  checks exposed height and leaves the deep floor alone. The ground uses the red
  channel of its existing shade texture and keeps the original cached forest
  data intact. This costs a 16 MiB CPU copy when using a shared shade map.
- The high-detail test reef went from 77,797 to 78,721 triangles for the rock
  and coral, and from 7,898 to 8,998 for the kelp. The same two draws carry
  them. There is no new rendering pass or ground texture binding. The budget for
  triangles is a regression check. Frame rate still needs its own measurement.
- The playground accepts `effect=odyssey-world&seat=10&t=8&orbit=0&maxFps=30`.
  Try 8 and 9 or a second time such as 32. The isolated view omits the glass,
  card and camera bank. The in-game comparison includes them. The real trip uses
  level selection for 5 through 11 and back to 10. The unlock frontier, route,
  levels and gameplay in the project are unchanged.
- The new viewer contains 15 matched stops plus 73 frames from the trip, including
  the cards. The ride uses the normal camera durations with a 30 fps cap. These
  are samples, so short events can fall between frames. The animal clocks vary.
  WebGPU and a low-quality WebGL2 playground check showed no validation errors.
  The Odyssey and Earth Core run passed 4,045 tests in 331 files. The isolated
  production build and boot closure check passed. The large-chunk warning and
  the two earlier lint errors remain. High frame rate was left unmeasured.

## Second visual pass · all eight chapters

Open `artifacts/odyssey-visual-review-2026-12-16/detail.html` locally. Pick a
chapter, then one of the two named views. Drag to compare with the first pass,
or switch the left side to the original. The right side always shows this pass.
Use **Board cards** to look through actual selections. **Play crossing** samples
both directions with the UI present. The arrows step one sample at a time.
The viewer loads images for the current view only.

### What changed after the reef rebuild

| Chapter | Where to look | What makes the difference |
| --- | --- | --- |
| Earth Core | 2, 5 and the crossing to 6 | The two long falls have broken strands. On High, the same fields that push and crack the plates break the impact waves into irregular arcs of orange and gold. The two shorter falls break up above the lake and leave no impact rings. Fountain light catches the rock above it. The steam curls catch the light as they turn. Bright edges on the vent bubbles pick up the blue water and the warm light below. |
| Deep Ocean | 8–10, .092 and the breach | The school flashes in sequence as the fish bank. Detail on the jellyfish bells moves with the contraction. The spacing of the shafts opens up views through the water. A broken lip of spray and glints along the longer droplets lead into the island light. |
| Surface World | 13 and 17 | Wet sand now breaks around groups of tide rocks. The stones reuse the existing meshes and sit outside the deer clearings. Taller patches catch the gusts. Cooler interiors and lit edges separate the blossom crowns, including from the next chapter. |
| Mountains | 19, 23 and 24 | Pockets of snow turn across the rock grain. Cool cuts and warm scree interrupt the long lower slopes. The mist has two different drifts. Light on the ibex shoulders helps against the shaded shelf. The terrain in the underwater view uses the same snow mask. |
| Sky | 32, 34 and .71 | Each spray of snow carries the wind at the time it left the summit. Cloud shadows and highlights depend on depth and cover. The hard line at the far horizon eases away in the last stretch of atmosphere, leaving a sharper edge from orbit. |
| Space | 38, 45, then the trip from 46 through 49 | High clouds pick up dawn and weather remains visible in moonlight. The three moons can cast shadows across the rings as well as the giant. The held approach, fixed giant and single lens across the dive remain in place. |
| Black Hole | .882, 49–56 and the approach to 57 | A late rim of amber follows the closing light. The projected cube edges separate in depth and leave the glass clear. The hall picks up reflected headlights before the boulevard comes into view. |
| Urban Dreams | 57, .989 and first light | A Blender coupe fills the gap between each pair of moving lamps up close. The spire’s wave reaches the road, roofs and train windows. Two layers of distant roofs and masts give the horizon depth as the eye rises. Dawn catches the glass from above, with more room for the chart amid the lanterns. |

The falls can be inspected with `effect=odyssey-sea-vent&pose=impact&fall=1&p=.018&t=9&quality=High&orbit=0&maxFps=30`
in the playground. Try `fall=2` at 14 seconds. This side view gets around
the pillar. Orb 2 shows how much of each wave is visible on the actual board.

The eight places also have separate changes. In order, a low gold wave runs
across the Tide. Fissures open in the Cradle. A second wave answers in the
Lattice. Lightning reaches the floor of the Nave. The Flock banks into copper.
Light climbs the steps as the flights recede into violet. A second reflection
turns in the Jewel. Wet bristle marks split along the moving paint. The hall
still opens with the camera on the last stretch.

### Glass and ribbon

- At 2 a star tip disappeared into the sphere when the camera banked. The award
  now moves just far enough towards the eye to clear the glass. Its projected
  size and position are preserved, with depth testing still enabled. Empty
  slots have a clearer outline. The shine and halo fall away on distant orbs.
- The near Space ribbon was still a wide blue strip seen end on at 38 and 45.
  Even the middle of a cylinder viewed along its axis gets very little
  front light. The shader measures across each ring in the camera view using
  the curve tangent. A silver thread stays visible in the indigo as the camera
  banks. The thinner near profile eases back to its normal width in the
  distance. The body carries one extra three-component attribute. The haze
  needs none. No extra path draw.
- The route, orb coordinates, unlock logic, level content and level design
  stay unchanged. Future orbs still overlap in perspective on the long held
  approach. Reducing the distant glows helps. Moving the orbs or turning the
  camera here would change the approved framing.

### Timing, cost and checks

- The late Space sequence has two useful readings. The regular comparison
  advances rapidly from view to view. Entering the dive immediately after
  those jumps can catch the hole still dark. **Play approach and dive** runs
  from 46 to 49 with a pause at each selection. The disc is lit and remains
  continuous through the passage. Both use the same lens. The code still
  honours the time the hole takes to wake.
- Selecting 49 after the plunge holds a wide view over the Tide. Its physical
  node is back at the mouth, before the hairpin. Refocusing it would send
  the eye back out. The shot labelled Orb 49 shows the reveal seat. The card
  and travel samples show the actual arrival. At chapter boundaries the old
  card can remain until travel settles even as the new chapter title appears.
  No selection or gameplay timing changed.
- Blender 5.3 runs `scripts/blender/odyssey/odyssey_boulevard.py` in the
  background with factory settings. The baked mesh has 156 triangles, five
  surface types and tyres grounded on the road. Six lanes of 25 possible cars
  add one instanced draw on High and Medium, up to 23,400 triangles. Positions
  and lamp reflections share the same moving cell, offset and density clock.
  Bodies fade out over 98–160 units before either end recycles. Low keeps
  the lights in the street material. This is the main new draw to measure.
- The playground checks used Chrome WebGPU with a 30 fps cap. The real board
  checks used separate High sessions at 1280 × 800, scale 1, one chapter
  and its neighbours at a time. The review contains 135 matched positions,
  all 60 card selections and 479 more samples from normal trips.
  The extra trips include the late dive, all seven doors in both directions
  and 57 through 60. The ending uses completed progress and six times from 2 to
  65 seconds on the ending clock. Weather, animation phases and the door clock can differ.
  No WebGPU validation errors or uncaught exceptions were reported in these
  runs. The slideshow samples motion and cannot rule out every single-frame
  defect or every possible look-around angle.
- `node node_modules/vitest/vitest.mjs run odyssey earth-core urban-neon-shaders --maxWorkers=6 --reporter=dot`
  passed 4,048 tests across 331 files. This includes banked awards, rail
  tangents, boulder clearances and traffic placement. The isolated production
  build, boot closure and whitespace checks passed. The build still warns
  about large chunks. The two existing nested conditional lint errors in
  `OdysseyBoardController.js` remain. No 400 fps claim is made from capped
  captures. The performance run was deferred by request.

## Surface World · the morning crossing

The local [Surface World viewer](../artifacts/odyssey-visual-review-2026-12-16/island.html)
starts at 14. Use **Compare** and drag the divider, or switch between
**Before** and **After**. The baseline for this comparison is the end of
the previous eight-chapter pass. The images come from separate sessions,
so the light, weather and animals can be in different phases.

### Where to look

| View | What fell flat | What changed |
| --- | --- | --- |
| 10 through 12 | Parallel sand ridges continued out of the sea. The beach was a straight band between water and turf. | The ridges give way to finer sand above the swash. The wet edge breaks around shell and wrack. Slabs and smaller fragments catch the light and cast short shadows. The curling swell carries turquoise light out of the shallows, with more holes in the trailing foam. |
| 13 through 15 | The head-on approach showed the same flower pattern for most of the width of the field. The woods were nearly black underneath. | Two displaced orientations of the Blender meadow texture separate short grass, bare patches and drifts of flowers. Bent leaves, oats and flower heads stand above it. The same wind moves them and the crowns. Sun catches young leaves on the upper branches. Skylight reaches under the canopy. |
| 16 and 17 | The open meadow and the sky had too little depth. The rail and the orb often hid the herd. | A break in the low cloud moves over grass and mist. Cloud shoulders pick up warm morning light above cooler folds. The improved morning colours fade into the existing afternoon. Wing tips now fold about a hinge, and the blossom curls around its centre. At 17 the view rises enough for the horses to graze below the glass. |
| 18 through 20 | The tarn was hard to separate from the shaded slope. The reflection could have a hard diagonal edge. The swans were often off the left edge. | Green shallows deepen to blue. Wind widens the reflected skyline and reveals patches of blue sky within the dark mountain reflection. Reeds stand on dry ground at the edge. The camera looks west at 18, then returns to the climb. |

The deer, horses, swans and heron now read sunlight, moving cloud shade
and forest cover at their animated positions. The calf's markings follow
its skin, highlights move with the horses' coats and manes, and the pond
birds pick up a cool bounce under the wings. Animal routes, skeletons,
footfall timing and the swans' wakes remain in place. The animals still
move in and out of view. The camera never calls them to the orb.

### Continuity and cost

- The seated yaw and pitch in degrees are now (−12, 4) at 12, (9, 10)
  at 17 and (−14, 1) at 18. Wider trial turns brought the ends of the
  goose flights into view at 12 and 17. The final choices pass the widest
  lens checks. The spline, orb positions and states, ribbons, levels and
  level rules are unchanged.
- The landing retains the terrain and waterline used by the glade,
  pines and submerged reef. Both lakes retain their outlines. The north
  lake uses cooler lanes of wind on its shelf. The visible lake on this
  route is the tarn. The double rainbow remains in a clear sky.
- On High the 22 planted banks use a single indexed draw. Each plant has
  20 triangles and shrinks away between 195 and 360 world units before
  the batch is culled. The glacial stone and 17 fragments use a second
  instanced draw with a fixed 80-triangle silhouette. With no culling,
  the full rock field uses 24,160 triangles at its most detailed setting.
  Stone shadows use the existing light texture. The ground material
  gains no new texture binding. The extra shading and draws still need
  timing on the target machine.
- The two new Blender sources are
  [odyssey_tussock.py](../scripts/blender/odyssey/odyssey_tussock.py) and
  [odyssey_erratic.py](../scripts/blender/odyssey/odyssey_erratic.py).
  The generated meshes live beside the world renderer. For a repeatable
  study of the scene with its animals, open
  [the island playground](http://localhost:5173/playground.html?effect=odyssey-world&islandLife=1&seat=17&t=8&orbit=0&maxFps=30).

### What was checked

- The High WebGPU comparison has 48 matched views. They cover all eight
  island orbs, the normal player cards, the board, positions along the
  approach and both crossings. The 114 additional travel samples include
  10 to 11 and back, the ride from 11 to 18, the return to 17, and the
  climb from 18 to 19 and back. The two neighbours ran separately. There
  were no reported WebGPU validation errors or uncaught exceptions, and
  I saw no sudden changes in the sampled crossings. Capture was capped
  at 30 fps. This cannot exclude a one-frame fault between samples.
- The six **Field notes** views are separate playground studies with the
  board hidden. At this distance the mesh edges on flowers and the soft
  approximation of the reflections are easier to see than on the route.
  I checked the northern lake's shelf, reflections and islets separately
  from [above its south arm](http://localhost:5173/playground.html?effect=odyssey-world&orbit=0&maxFps=30&p=.228&eye=274,499,-1400&at=160,354,-1717&fov=56&t=29).
  This camera is behind the mountain, outside the island route and its
  normal tree coverage. The WebGL fallback was spot checked at 17 on Low.
- `node node_modules/vitest/vitest.mjs run odyssey earth-core urban-neon-shaders --maxWorkers=6 --reporter=dot`
  passed 4,056 tests in 332 files, including island planting, shader
  generation, rock shading, bird visibility and clearance along the rail.
  The isolated production build and boot check passed. The build warns
  about chunk size and mixed static and dynamic imports. The two existing
  nested ternary lint errors in `OdysseyBoardController.js` remain.
  The 400 fps measurement was deferred by request.

## Space and Black Hole · from orbit to the boulevard

[Open the comparison viewer](../artifacts/odyssey-visual-review-2026-12-16/cosmos.html).
Start with [the approach and dive](../artifacts/odyssey-visual-review-2026-12-16/cosmos.html#4/hold46)
and press **Play**. Then try [the doors in both directions](../artifacts/odyssey-visual-review-2026-12-16/cosmos.html#5/hold49)
and [the passage out](../artifacts/odyssey-visual-review-2026-12-16/cosmos.html#6/step29).
**Compare** puts the previous Odyssey pass on the left. The two runs
share camera stops but their clocks can catch different stages of an
animation. The **Studies** tab includes closer Playground cameras.

### Priorities from the route

1. **Keep the eye on one source of light from the approach into the Tide.**
   The old disk lost its internal motion in broad, bright bands. At the end
   of the dive the last glint and the first sunrise aimed in different
   directions. They now meet at the centre of the closing sky. The room
   settles back into its authored frame before the first stop.
2. **Give the stretch from Earth to the held approach more depth.** At
   35–38, much of the night side went black between events. At 39–43
   the planet, rings and spiral looked flat when an event was quiet.
   Keep the planet in place and let its weather, rings and moons move.
3. **Make the eight places distinct through movement and materials.**
   Some changes of mood replaced an entire facet or brushstroke at once.
   The Lattice broke into dots at distance, the Flock lacked a collective
   turn and the Hall could flicker at its corners. The last room should
   already feel like the first street in Urban Dreams.

### Chapter 6

| Where | What to watch |
| --- | --- |
| 34 → 35 and the first circuit | Cool light reveals night cloud banks. Their higher edges pick up copper light at dawn. The moon leaves a filtered reflection on the sea. Coastal lights, a fringe below the aurora and the shadows in the weather separate the layers. |
| 39–43 | An eye and smaller storms interrupt the giant's belts. Moving spokes and ice highlights break up the rings. Crater rims and polar light distinguish the three moons. Their transits and shadows retain the original orbits. |
| Open space | Two blue jets move inside the comet's tail alongside a copper dust fan. Forks, dust lanes and small emission regions break up the spiral. A broken shell cools around each nova under its original timing and brightness controls. The background nebula has dark rifts and torn edges along the band. |
| 46 → 49 | The same lens carries the disk through the dive. A periodic flow in the baked gas texture bends hot streams around darker troughs. Fine bands merge at shallow angles. The closing ring carries thin arcs of colour into the last point of light. |

The quieter view after quickly jumping through level cards is intentional.
The disk takes time to wake. The viewer keeps a second, rapid crossing
after the normal ride for that reason. To isolate the planet, open the
[giant study](http://localhost:5173/playground.html?effect=ch6-giant&orbit=0&maxFps=30&t=24&tilt=9&azimuth=30&distance=4.8)
with the Playground server running. The Space study now clips the rail
at the player's horizon.

### Chapter 7

| Stop | What changed |
| --- | --- |
| 49 · Tide | The last point opens into a low sun. Its reflection breaks into moving ripples in the violet sea. |
| 50 · Cradle | Eroded ribs and lit edges separate the pillars from drifting star clouds. |
| 51 · Lattice | Blue and amber beams twist through the joints. The far ends fade gradually. Less jitter and a broader core hold the lines together. |
| 52 · Nave | Twin lancets, rose tracery, gold mouldings and lit vaults repeat in the water. |
| 53 · Flock | Currents run through the sheets of light. Close wings bank from blue to copper. The dusk dissolves into broken reflections beneath them. |
| 54 · Stairs | Light catches the edge of each glass flight, its inlay and a second line inside the glass. The undersides retain a cool tint. |
| 55 · Jewel | A spectrum follows the shallow bevels. The reflected worlds dissolve into one another with their own colours and patterns. |
| 56 · Paint | The brush leaves separate bristles and raised edges. Light skims the wet ridges. Both pigment changes and the farthest layers fade in and out. |
| 56 → 57 · Hall | The grid straightens into banks of windows and pairs of lamps. Their reflections lead into the boulevard. Each bay retains its lights as it turns from a wall to a ceiling. |

Light travels along the projected hypercubes by counting how many axes
separate each corner from the starting corner. All four edges agree on
the phase where they meet. The thin centre of the Space rail continues
through the plunge, picking up each room's colour. The extra pearly light
follows the lit frontier. The glass, locks, completion stars, route,
camera stops, levels, unlocks and event schedules are unchanged.

### Checks and limits

- High on WebGPU at 1280 × 800, with the capture rate limited to 30 fps.
  Each run covered one chapter and its immediate crossings. I checked
  34 ↔ 35, 35–48, 46 through 49 with the normal wake, 48 ↔ 49 after
  rapid selections, each stop from 49 through 56, all seven doors in
  both directions, and 56 ↔ 57. No WebGPU validation errors or uncaught
  exceptions were reported on the completed runs. The viewer steps
  through samples and cannot exclude a fault between them. The viewer
  contains 71 comparisons, 324 other travel views and 17 studies.
  All 483 images decoded in the browser.
- Playground studies used a fixed clock and the shipping shaders.
  I also spot checked Earth and the Flock on WebGL2. The giant study
  is a close inspection camera. Some of its smaller storms and craters
  are only a few pixels wide in the playable views.
- No added full-screen pass or new ray steps. Gas and nebula detail
  also use the existing bakes. The new shading adds arithmetic and the
  hypercubes carry one extra static float per vertex. The High 400 fps
  check remains deferred by request.
- 4,058 tests passed in 332 files, including checks of the sun direction
  and edge phase at every hypercube corner. The production build and
  boot closure check passed. The existing bundle size and mixed import
  warnings remain, as do the two nested ternary lint errors in
  `OdysseyBoardController.js`.

## Urban Dreams · first light

[Open the city review](../artifacts/odyssey-visual-review-2026-12-16/urban.html).
Start at [Orb 58](../artifacts/odyssey-visual-review-2026-12-16/urban.html#1/L58)
and drag **Compare** across the skybridge, road, rail and tower.
The [round trip](../artifacts/odyssey-visual-review-2026-12-16/urban.html#4/hold57)
keeps the cards on screen. **Play** steps through samples from the
ride. The [Hall crossing](../artifacts/odyssey-visual-review-2026-12-16/urban.html#3/step6)
starts on the Chapter 7 side. The [ending](../artifacts/odyssey-visual-review-2026-12-16/urban.html#5/E0)
uses the game clock with all sixty orbs complete and the interface hidden.
Choose **Watch First light** for the [silent MP4](../artifacts/odyssey-visual-review-2026-12-16/urban/First-Light.mp4).
It follows a single uninterrupted run from the avenue to sunrise.

### What mattered most

1. **Give the last shot a recognisable tower.** In the previous view the
   mast narrowed to a plain needle against the sunrise. Four lit galleries,
   ribs, setbacks, fins and a split crown keep its silhouette legible through
   the night and the dawn. The ignition travels continuously up a single
   mesh. The observation decks catch a warmer light than the glass.
2. **Carry the light out to the horizon.** The outer districts used to
   stay almost still as the eye rose. Banks of windows and roof lights now
   answer the wave. The Retrosun, moving clouds, distant facades and
   reflections pick up the dawn at different heights. The last volleys
   leave falling sparks. Pleated lanterns continue drifting after the
   sun has cleared the buildings. The established timing, reduced motion
   and flash controls still govern the sequence.
3. **Make the street worth looking down at.** Rain, tyre tracks,
   puddles, crossing paint, reflectors and headlight beams break up the
   broad mirror on the boulevard. Passing cars pick up the colours of
   the signs. The first experiment let too much light spill across the
   pavement. The finished version confines more of it to the wet lanes.
4. **Give the city inhabitants.** Trains have curved shoulders and
   roof glazing. Passengers interrupt the lit windows. Walkers pass
   behind the braces of a vaulted concourse. The wheel has illuminated
   cabins and truss work, with its placement and sign ordering preserved.
   The screens carry breathing light, falling glass blocks and a tiny
   moving sunset. On the right, the hologram projects the Chapter 6
   coastline through a rotating grid.
5. **Keep the ribbon distinct from the signs.** The silver filament
   leaving the Hall gains pink edges in the city. Its light still follows
   the frontier. The camera, route, shared orbs, progression and levels
   are unchanged.

### Assets and checks

- The [tower](../scripts/blender/odyssey/first_light.py) and
  [transit models](../scripts/blender/odyssey/city_transit.py) are Blender
  bakes. The review links both editable scenes. The game uses compact
  triangle data and retains instancing for the trains and bridges.
  Run `node scripts/bake-odyssey-hologram.mjs` to resample the small
  height grid if the orbital terrain changes.
- The final High WebGPU runs at 1280 × 800 covered all four orbs and
  cards, travel both ways, the portal in both directions and the 66 s
  ending. No console or WebGPU validation errors appeared in these runs.
  The review has 32 comparisons, including four fixed-time studies.
  All 238 images decoded, and the recording played and sought to the
  fireworks, lantern release and sunrise in Chrome.
  Separate runs can catch different weather, traffic and animation phases.
  Travel samples cannot rule out a discontinuity between frames.
- Playground checks included a tall view, a Low WebGL2 street view, a
  High WebGL2 hologram and close camera studies. Fine details such as
  passengers are only a few pixels across from the rail. The projection
  uses a single extra vertex
  attribute. The extra shading uses existing draws and adds no full-screen
  pass. Captures used a 30 fps cap. The High 400 fps check remains deferred.
- 4,062 tests passed in 333 files. New checks cover the tower's height
  and finishes, the transit meshes' dimensions and texture coordinates,
  and the hologram's seam and terrain samples. Targeted lint, the production
  build and the boot closure check passed. The existing bundle size and
  mixed import warnings remain.

## Mountains and Sky · from the tarn to orbit

[Open the comparison gallery](../artifacts/odyssey-visual-review-2026-12-16/alpine.html)
and use **24 → 23** and **33 → 34** to see the two changes that were easy
to miss in still views. The slides cover orbs 19–34 and the three crossings.

1. **Keep the world moving with the eye.** Direct clicks selected the new
   orb's weather on the first frame. On the way to 34 the sunset disappeared
   before the summit left the frame. The camera now supplies the same eased
   progress to weather, the climb, wildlife and the handover to orbital Earth.
   A reversal starts from the light currently on screen. Selection and unlocks
   keep their own timing.
2. **Give the climb a middle distance.** The broad grey slopes below the
   snow and the similar clearings at 24–26 needed detail at the size of the
   trees. A [Blender model](../scripts/blender/odyssey/alpine_crag.py)
   of a fractured buttress and two flakes forms outcrops and fallen rock.
   The ground picks up their shadows. High adds two instanced batches, one
   for the rock and one for the alpine flowers. The green woods, rainbow,
   tarn, herd's landing shelf and original summit silhouette stay in place.
   Mist breaks into thinner strands, the ibex coats and horns take the light,
   and the eagle's outer feathers flex as it banks.
3. **Separate snow from cloud.** Warm faces and cold gullies pick out the
   ridges. Gusts lift the fine snow above the heavier plume. The cloud towers
   and lower deck used to wash into one pink band. Existing samples of
   sunlight and thickness now separate the peach crests from the shaded
   lavender cores. No extra volume steps or render pass. High wisps break
   into short banks in the afterglow. The moon has lit crater rims and
   earthshine. Meteors follow a great circle and cool along their trails.
4. **Leave space around the glass.** The direct return from 24 to 23 used
   to put a large part of the preview across the lens. A shallow arc takes
   direct mountain moves up and west, carrying the aim by the same amount.
   The rail, orb seats, glass, ribbon, levels and board layout are unchanged.
   A test samples all 56 directed mountain moves at 50 points each. It
   checks clearance from every orb centre and the original endpoint poses.

The review has 46 paired views of the orbs, cards and route, 22 paired
frames of the two glides, and separate studies of the animals, sky and Low
WebGL2 fallback. All 405 image references decoded. The game captures used
High WebGPU at 1280 × 800 with a 30 fps cap, one chapter and its seams at
a time. The sampled rides and the crossings in both directions showed no
rendering errors. Independent runs have different weather and camera drift.
Samples cannot rule out a change between frames. The 400 fps check remains
deferred.

The Odyssey, Earth Core and urban shader run passed 4,069 tests in 334
files. Targeted lint, the production build and the boot closure check
passed. The existing bundle size and mixed import warnings remain.

## Sky into Space · above the clouds

[Compare the climb, orb 34 and the round trip](../artifacts/odyssey-visual-review-2026-12-16/ascent.html)
or [watch the flight](../artifacts/odyssey-visual-review-2026-12-16/ascent/Flight.mp4).
The comparison starts paused near the old deck edge. Drag the divider,
step with the arrow keys or play the full nine seconds. The round trip
uses the game’s travel timing from 33 to 34 to 35 and back to 34.

The old climb exposed the outer edge of the cloud sea. From above,
its relief flattened into a pale sheet and all the overlapping volumes
painted the distant planet into themselves. Seen through a gap, the
orbital weather had little connection to the towers overhead.

1. The local deck and the first weather on Earth now sample the same
   wind-driven banks. The planet intersects a shell at the mean height
   of the deck. Both views use Sky’s units and clock. The nine moving
   towers contribute soft footprints and shadows even outside the camera
   view. Wind bends the smaller cells along the larger lanes.
2. The high wisps clear on shorter sightlines first. The climb still takes
   the eye above every tower by orb 34. Only after passing the tops do
   the small shelves and then the tower edges break up. Their transparent
   layers now show the weather underneath directly. The warm crests stay
   visible longer than the small patches as the coast comes into view.
3. This uses the existing sculpted clouds, weather texture and draw passes.
   The route, travel timing, orb states, levels and the altitude at which
   the planet takes over are unchanged.

Checked the late Sky crossing in the Playground on High WebGPU and
portrait Low WebGL2, including steeper views and several weather phases.
The game recordings used High WebGPU at 1280 × 800 with a 30 fps cap.
The two comparison runs use 270 matching route positions and simulation
times with slight independent camera drift. The live recording uses a
later weather phase. We also checked 13 board views and stepped through
the frames around the last volume draw. No distinct jump or rendering
error appeared in the sampled crossings.

All 4,073 tests in 335 files passed in the Odyssey, Earth Core and urban
shader run. The new tests cover the overlap of the two layers, tower
clearance sampled over two hours and reversing the transition on High
and Low. Targeted lint, the production build and the boot closure check
passed. The build still warns about mixed imports and large chunks.
The 400 fps benchmark remains deferred.

## Earth Core · the lake and the first ascent

[Compare the lake, climb and vent](../artifacts/odyssey-visual-review-2026-12-16/core.html)
or [watch the trip from orb 1 to 6 and back to 5](../artifacts/odyssey-visual-review-2026-12-16/core/Ascent.mp4).
The first two Board views show a new player at the lake. In the film,
step through the opening around 10 seconds, then the return around 14.
These are separate runs with some variation in the camera drift and the
timing of eruptions.

### What the player sees

1. The seven large fountains faced the travelling camera. All seven were
   behind the player at the first stop. A smaller vent now opens a little
   later on the near side of the lake, at one of four sites. It stays there
   until the jet settles. The crust heaves, splits and cools around it.
   The dark plates and moving channels also carry through to the cheaper
   lake material.
2. The old pillars looked cylindrical at the waterline. The Blender
   model in `scripts/blender/odyssey/core_basalt.py` builds broken columns
   with tilted joints and chipped edges. Three variations stand in the
   lake. Reflected light and rings of sparks mark where they meet it.
   The broken far shore gives the long views a second layer of rock.
3. Ribs of basalt and mineral seams catch reflected light as the shaft
   turns. Each long fall now throws spray in time with the surge reaching
   its foot. The two shorter streams break apart in the air. Fine flames
   curl around the pulsing First Heart.
4. Three rising banks of gold separate as colder water shows through.
   The six smokers keep their seats on the vent wall. Their mineral
   ridges pick up blue reflections, the plumes bend in the current and
   bubbles carry the eye up into Deep Ocean.

The route, camera positions, chapter timing, orb design, unlocks and
levels are unchanged. The extra spray and jets share the existing draw
and respect reduced motion. At orb 1 on High, both views took 59 draw
calls. The triangle count rose from 289,313 to 316,301. Those counts
do not establish frame time. The 400 fps benchmark remains deferred.

### Checks

Checked the effects in the Playground and the game, including High
WebGPU and the WebGL2 fallback. The review contains 26 pairs of views,
14 board views and a live round trip at 1280 × 800 capped at 30 fps.
No visible cut appeared in the frames reviewed through the steam in
either direction. The camera tests now include the two focused views
as well as the travelling view. Other tests cover the column bases,
lake geometry, spray placement and both shader backends.

All 4,077 tests in 335 files passed in the Odyssey, Earth Core and
urban shader run. Targeted lint, the production build and the boot
closure check passed. The build still warns about mixed imports and
large chunks.

## Deep Ocean · from the smokers to the island

[Compare the reef, wildlife and breach](../artifacts/odyssey-visual-review-2026-12-16/ocean.html)
or [watch the trip](../artifacts/odyssey-visual-review-2026-12-16/ocean/Breach.mp4).
The film follows 5 → 6 → 7 → 8 → 9 → 10 → 11 → 10. Try the split
view at quarter speed around 15–16 seconds and again near 20 seconds.
The two recordings differ slightly in wave timing and camera drift.

### What changed

1. The waterline was the largest break in the journey. A wide, flat
   band of turquoise hid the island until the camera cleared the sea.
   The underside now catches broken reflections at two scales. In the
   last four units the refracted view widens and the film thins to show
   the island behind it. The opening follows the three waves under the
   lens, so a trough and a crest reveal the shore at different heights.
   Drawing the clouds behind the film during the crossing keeps their
   shape in view on the return dive. Spray breaks into beads and fine
   streaks as the eye clears the wave. The cheaper water material keeps
   its simpler view of the sky until the film clears.
2. The arch and the needle had large bare faces in the first three
   close-ups. Scroll corals now grow from actual vertices on those
   rocks. Fine branches fill out the fans. Warm edges on the plates
   lead from the darker garden into the shafts over the seamount.
   Small points of light break up the bed beneath the arch. The kelp
   catches sunlight through the blades as they turn.
3. From directly below, large animals could read as black silhouettes.
   Moving light now picks out the whales’ throat pleats, the whale
   shark’s markings and the wings of the manta. The shoals flash as
   they bank. Light runs down the arms of the jellies. The dolphins
   carry wet highlights out of the bay and leave broken foam rings.
   The existing animal models and swim paths are intact.

The route, camera positions, level design, shared orbs, ribbon and
unlocks are unchanged. The High reef grew from 78,721 to 79,648
triangles in the existing mesh, within the 80,000 limit. At orb 6
the whole High view took 56 draws in both captures and rose from
926,214 to 927,141 triangles. The crossing brings the sky clouds in
earlier. The captures do not establish frame time. The 400 fps check
remains deferred.

### Checks

Reviewed the Playground on WebGPU and WebGL2 and the game on High
and Minimal. The gallery contains 40 paired views, six board views
and the 1280 × 800 trip capped at 30 fps. Stepped through the smokers,
the breach and the return dive. The mountain stays in sight through
the crossing on High. The board views include earned stars, the open
orb and the locks against both dark and bright water.

New tests check the rock contacts, the light window at orb 10 and
the crossing through the range of swell heights in both directions.
All 4,080 tests in 335 files passed in the Odyssey, Earth Core and
urban shader run. Targeted lint, the production build and boot
closure passed. Mixed imports and large chunks still draw build
warnings.

## Orbs and ribbon · light across eight worlds

[Compare the orbs, path and board](../artifacts/odyssey-visual-review-2026-12-16/orbs.html).
Try the split at orb 14 over the beach, then orb 45 just before the dive.
The 2× control enlarges the centre. Each chapter has its own film.

### What needed work

In Earth Core and Space, bloom reduced the next orb's glass and
halo to a white rim. In sunlight the ribbon could look like a flat cream stripe.
Against lava the place where the light reached the glass was hard
to pick out. From orbit, tiny bright padlocks competed with the
nearest lock. When the ribbon changed speed at a handover, the
animation applied the new speed to the whole time since startup.
That could make the highlights jump after a long session.

### What changed

- Kept the round silhouette, the original pictures, the fine selection
  ring and the etched lock from the [glass marble design](ODYSSEY_ORB_DESIGN_2026-10-23.md).
  The glass now reflects a band of sky and ground colour that shifts
  with the view. This uses the chapter light and a reflected direction,
  without a second camera or reflection texture.
- Two tapered arcs mark the next playable orb. On the two-second
  pulse, a spark meets the incoming edge of the glass. Its position
  comes from the curve tangent at that orb. It softens when the eye
  looks straight down the path. Orb 1 has no incoming segment.
  Completed orbs keep their gold stars and dark, unearned slots.
  Distant locks stay quieter. Their silhouettes still overlap where
  the route points straight at the hole.
- The lit path has a fine filament, shaded sides and glints that
  merge at a distance. A crest moves up the earned section to the
  current orb. The furthest unlocked orb still sets the end of the
  lit path, even if an earlier level remains open.
- The ribbon keeps its eight looks from basalt to neon. When we
  build it, we calculate how long light takes to reach each point,
  blending the speeds over the same distances as the scenery.
  The director's speed now applies only to the elapsed frame.

The path still uses the same body and haze draws. The body stores
one extra float per vertex. The orbs share one new direction uniform.
All 60 level positions, the route, camera, unlock rules and levels
inside the orbs are unchanged.

### Checks

Iterated on the orb and ribbon in the Playground using WebGPU and
WebGL2. Captured each chapter and its handover separately on High
at 1280 × 800 with a 30 fps cap. The review has 158 before/after
pairs, covering all 60 orbs, 58 positions between orbs, 24 views
with the level panel open and 16 extra views at the two ends of the
journey. In the fold, each room finishes opening before we capture
its orb. The films show the doors opening in motion.

The eight short films use the game camera and staged progress.
The review camera can travel past the current orb to show where
light gives way to the locked part of the path. The films show the
new version. The comparison stills come from separate runs, so idle movement,
waves, wildlife and particle positions can vary. The first light
frames use the ending clock at the indicated times.

Draw and triangle counts matched in the two High captures at the
open orb of each chapter. For example, orb 3 used 57 draws and
314,499 triangles, orb 14 used 115 and 1,976,003, and orb 45 used
35 and 268,059. These counts do not measure shader cost. The
uncapped 400 fps check remains deferred. Also checked the approach
to the hole in the game on Minimal with WebGL2.

All 4,085 tests in 336 files passed in the Odyssey, Earth Core and
urban shader run. New coverage includes both shader backends, the
seven handovers, changes in speed, pausing and an open level behind
the furthest unlocked level. Targeted lint, the production build and
boot closure passed. The build still warns about mixed imports and
large chunks.

## Through the glass · orbs 9 to 11

The shared orb transition opened so quickly that the glass seemed to
disappear. The reward sparks barely moved beyond their own width,
and the new ribbon could be fully lit before its pulse left the orb.
At the breach, the arrival pulse could peak behind the spray.

The portal now opens inside the tracked glass. Two reflections skim
its edges. Refracted light takes its colour from the chapter and
moves in depth with the passage. The same layers run in reverse on
the way out. The existing cover and readiness checks still determine
when the level or map can be seen. Leaving an unfinished level opens
back onto its own orb.

Earned stars arrive individually. Empty slots hold still. A darker
pool of chapter light separates the score and rewards from the board.
The reward sparks now travel in proportion to the size of the art.
On the map, the stars settle into the crown and catch the light as
they touch down. A first clear sends light along the newly opened
stretch. The ribbon and its glow follow the same edge and stop at
the earned orb. Progress is saved independently. A return to an
already unlocked stretch leaves it lit.

The light uses the ride's timing, including the extra time for the
breach and the plunge. The final ocean capture shows the pulse reach
orb 11 as the spray clears and the halo open over the island. The
route, camera timings, level content and reward rules are unchanged.

### Visual checks

- Checked the portal in both directions in the Playground and the
  ribbon and orb response on WebGPU and WebGL2. The portal study is
  available at `playground.html?effect=odyssey-portal-study&orb=9&way=in&t=0.57&maxFps=30`.
  Use `way=out` for the return.
- Recorded Deep Ocean and its handover to Surface World on High at
  1280 × 800 with a 30 fps cap. The [comparison](../artifacts/odyssey-visual-review-2026-12-16/gates.html)
  pairs separate runs by event. The [new run](../artifacts/odyssey-visual-review-2026-12-16/gates/flight.mp4)
  includes a one-star clear, a three-star duel, new themes and songs,
  both rides and entry into orb 11. The [early exit](../artifacts/odyssey-visual-review-2026-12-16/gates/return.mp4)
  shows a return without a clear. The films are silent. Test inputs
  advanced the goal and duel knockouts in a scratch save.
- Checked a previously collected reward and the narrow layout. On
  Minimal with WebGL2, reduced motion and reduced flashing at 430 × 844,
  the reward and controls fit together. No star, ribbon or awakening
  animations fired. The early exit from orb 10 returned to the map.
- All 4,129 tests in 339 files passed in the Odyssey, Earth Core,
  urban shader and transition run. Targeted lint, the production build
  and boot closure passed. The existing mixed import and large chunk
  warnings remain. The uncapped 400 fps check is still deferred.

## Between worlds · the seven chapter crossings

[Compare the seven crossings](../artifacts/odyssey-visual-review-2026-12-16/crossings.html).
Each tab opens paused on a key frame. Play starts the ride, Split lets
you drag the divider, and the two links below the film show the trips
in opposite directions. The return is a separate ride back along the rail.

| Crossing | What changed | Peak draw calls, before and after |
| --- | --- | ---: |
| [Earth Core → Deep Ocean](../artifacts/odyssey-visual-review-2026-12-16/crossings/1.mp4) | The last hot curls in the vent have a cool refracted edge. Copper light under the smoke and blue light on the bubbles meet in the same shot. | 72 → 72 |
| [Deep Ocean → Surface World](../artifacts/odyssey-visual-review-2026-12-16/crossings/2.mp4) | The spray builds over 115 ms. Light catches the edges of the draining sheet and the drops separate around the view of the island. | 130 → 130 |
| [Surface World → Mountains](../artifacts/odyssey-visual-review-2026-12-16/crossings/3.mp4) | The trailing edge of the moving shadow lets the sun back onto the grass, the trees, the rough side of the tarn and then the rock. | 111 → 111 |
| [Mountains → Sky](../artifacts/odyssey-visual-review-2026-12-16/crossings/4.mp4) | The gaps between the evening rays carry into the twilight belt. The fine snow turns with the gust above the heavier plume. | 94 → 94 |
| [Sky → Space](../artifacts/odyssey-visual-review-2026-12-16/crossings/5.mp4) | The afterglow follows the rising shadow on Earth's curve. Green light thins below each violet crown. Filtering the small folds at grazing angles removes horizontal streaks along the far arc. | 31 → 31 |
| [Space → Black Hole](../artifacts/odyssey-visual-review-2026-12-16/crossings/6.mp4) | Gold from the disc and blue from the galaxy spiral into the last point of light. Two glints run outward along the first horizon of the fold. | 42 → 42 |
| [Black Hole → Urban Dreams](../artifacts/odyssey-visual-review-2026-12-16/crossings/7.mp4) | Reflected windows, moving lamps and two lanes of colour in the Hall lead into the wet boulevard. The opening picks up the light of the street and the Retrosun. | 68 → 68 |

The camera travels past the first orb to frame a chapter. On the short
crossings, the swell could peak after the orb left the view. The ribbon
now takes the distance to the glass into account, including the space
between the camera and orb 5 at the vent. Orb 19 started to swell about
1.42 seconds after the clear, down from 1.93 seconds. The breach, plunge
and city run keep their longer timing. The rail, camera moves, orb seats,
levels, progression rules and reduced-motion choices are unchanged.

Each capture used a separate crossing on High WebGPU at 1280 × 800
with a 30 fps cap. A scratch save staged a three-star clear and ran the
game's ribbon, camera and arrival cues with the briefing hidden. The
silent comparisons align separate recordings by rail position during
travel. Weather, idle motion and sampling times can differ. These are
map views. They do not test a full playthrough with the board open.

The largest change between consecutive frame averages at the breach
fell from 59.0 to 13.1 grey levels out of 255 in the paired recordings.
This compares the mean luminance of each frame sampled at 64 × 40.
Local motion can still differ between two frames with the same average.
The draw counts above are the highest observed on each forward trip.
They do not measure shading time. The 400 fps check remains deferred.

Checked the effects in the Playground, including narrow WebGL2 views
of the orbital crossing and the plunge. The recorded trips in both
directions showed no rendering errors. All 21 films decoded, and the
viewer loaded each pair. The Odyssey, Earth Core, urban shader and
transition run passed 4,132 tests in 339 files. Targeted lint, the
production build and boot closure passed. The existing mixed import
and large chunk warnings remain.

## First impressions · chapter arrivals and the opening flight

[Compare the eight arrivals](../artifacts/odyssey-visual-review-2026-12-16/arrivals.html)
or [start at the lava lake](../artifacts/odyssey-visual-review-2026-12-16/arrivals.html#flight-1).
Choose a chapter and use Play to see the shot from the beginning.
All eight arrivals have split views. The flight has comparisons for
chapters 1, 2, 7 and 8 and final footage for the four chapters between.

The old travelling brief occupied the approach to the next orb. In the
opening, a title in the centre competed with the ribbon, and Earth Core
had no introduction. The chapter now has a small ink drawing in both
places. Follow the lake, whale, island, ridge, crescent, ringed planet,
fold and skyline from the map titles into the briefings. The light pools
around the words and breathing exercise, leaving room for the view.
The short name leads the full heading. The destination artwork travels
with the objective. Begin hands control to Pause and Map immediately
while the old heading fades in place. The fresh welcome still explains
the journey, and no chapter starts on a timer.

The flight to an early save used to bypass the rail inside Earth Core.
It now lifts from the lake into the shaft without following the first
bend's fast reversal. The lens opens during the climb and releases before
the dive. Both ends of the cruise ease into speed. On approach, the
camera turns as a unit and keeps the orb in view when the rail faces it.
Larger turns can take up to 1.65 seconds to settle. The parked views,
authored path, orb locations and chapter timings along the rail stay in
place. Scrolling cancels the flight from the current view and releases
the destination. Reduced motion opens on the saved orb.

| Saved orb | Largest turn between consecutive close-up samples before | After |
| --- | ---: | ---: |
| 5 · Earth Core | 21.65° | 5.09° |
| 8 · Deep Ocean | 21.55° | 5.71° |
| 52 · Black Hole | 3.15° | 1.94° |
| 59 · Urban Dreams | 4.40° | 2.47° |

These are angular differences between logged camera orientations once
the rail reached the destination, sampled about 33 ms apart. They
describe these shots only. The comparison player aligns opening flights
by phase so the two close-ups can be compared despite the timing change.

The first welcome and saved trips to orbs 2 and 5 used the actual entry
from Earth Core. Each later flight began at the previous chapter's last
orb in a separate session. The seven onward briefings used staged clears
on a scratch save. The silent High WebGPU captures ran with a 30 fps cap.
No single recording traversed the whole journey. The 400 fps measurement
remains deferred.

Checked the camera in the Playground and the game, including taking over
with the wheel during ascent and during the final turn. Checked the
reduced-motion shortcut on WebGL2 and the briefing at 960 × 600,
844 × 390 and 390 × 844. In the short landscape layout the farewell and
rule changes now occupy separate rows.

Two trips to orb 59 exposed a shader mismatch during the Neon District
prewarm. The temporary shop and billboard texture now takes a sampler
just like the incoming atlases. Replayed that swap in isolation and
repeated the flight twice without a validation error. No level artwork,
rules or objectives changed.

All 28 clips decoded and all 16 views loaded in the local viewer.
The Odyssey, transition, Earth Core, city shader and Neon District run
passed 4,304 tests in 349 files. Targeted lint, the production build
and boot closure passed. The existing chunk size and mixed import
warnings remain.

## First Light · the last victory and the map

[Watch the victory and return](../artifacts/odyssey-visual-review-2026-12-16/finale.html),
[follow the ignition](../artifacts/odyssey-visual-review-2026-12-16/finale.html#2)
or [jump to dawn](../artifacts/odyssey-visual-review-2026-12-16/finale.html#3).
Choose Split and drag across the image. Each scene opens paused. Play starts
at the beginning of that scene. These local comparisons are silent.

The last win used the usual goal line. The sky went black, and choosing
Explore the journey briefly exposed an empty well. The last registered
clear now earns its own words and eight points of light over the well.
The sunset carries into a panorama of the journey. Each chapter keeps
its boss artwork, its share of the ribbon and its earned stars. The sheet
gives up input as soon as the player chooses a destination. Its image
stays under the gate until the world is covered, with cleanup on abort.

At the top of the rail, the original spire was already bright when the
gate opened. A gold line now travels up the flutes and galleries, meets
the crown and releases a ring as the city wave starts. The last eight
colours come in pairs across the sky. The tower, beacon, ring, fireworks,
clouds and sun use the existing meshes and passes. The ending keeps its
66-second clock and immediate return of control on input.

[Inspect the orb cards](../artifacts/odyssey-visual-review-2026-12-16/selection.html).
Each chapter has open, cleared and locked examples. Chapters 3 and 7
also have the earlier cards to compare against daylight and the fold.
The header uses a second crop of the orb portrait and the chapter's
arrival drawing. Status is written out. The goal and earned tiers get
priority over the timing note. On narrow screens View map tucks the
card down to its portrait and Play. Details restores the briefing.

Recorded the last duel and ending on a separate local save, then checked
all 24 selections in individual chapter sessions. High WebGPU captures
used a 30 fps cap. Checked a 430 × 844 WebGL2 return on Minimal with
reduced motion and flashing, plus folding and reopening the phone card.
The three film comparisons and all 24 card views loaded locally.
The targeted run passed 4,307 tests in 349 files. Targeted lint, production
build and boot closure passed with the existing build warnings about
chunk size and mixed imports. The 400 fps benchmark remains deferred.

## Chapter atlas · browsing the climb

[Compare Chapters in Surface World and Space](../artifacts/odyssey-visual-review-2026-12-16/atlas.html).
Choose Open for the draggable comparison. Cleared and Locked show how the
same chapter responds to a different orb. The older layout let the selected
orb push the route below the fold. The atlas places the route on the landscape
and keeps the selected orb's goals and actions underneath.

The eight prints in `public/assets/odyssey/atlas/` are 1560 × 690 WebP stills
from the game, framed individually with the map controls, orbs and path
hidden. The horizontal profiles are illustrations. Stop order, objectives and
progress come from the registry and save. No camera positions, level data or
travel rules changed. The bottom-up ascent and select-then-play controls from
[the navigator record](ODYSSEY_NAVIGATOR_2026-10.md) remain in place.

Each route lights through the next available orb. Space balances its fourteen
stops over two rows on a laptop. On a phone the chapter strip and route scroll
independently to their selected items. Rapid chapter changes discard late
images. Both reduced-motion settings suppress the transitions.

Checked the interface with all eight chapters, large text, pointer input and
simulated shoulder buttons. Ran separate 30 fps High WebGPU sessions for
Surface World and Space, including keyboard selection, locked input, Escape
and Show on the map. Reopened Chapters at orb 14 and launched into play.
Checked Urban Dreams at 430 × 844 on Minimal WebGL2 with reduced motion and
flashing. The targeted suite passed 4,310 tests across 349 files. The build
and boot closure passed with the existing mixed import and chunk warnings.
The High frame-rate benchmark is still deferred.
