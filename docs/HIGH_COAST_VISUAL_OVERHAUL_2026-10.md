# High Coast — a new theme in Mountain's place (2026-10-13)

[December 2026 visual audit and verification](HIGH_COAST_VISUAL_AUDIT_2026-12.md) · [Screenshot gallery](high-coast-overhaul/december/index.html)

The owner asked for the Mountain theme (a legacy DOM/CSS theme: three canvas ridges, a CSS sky
gradient) to be replaced by a new theme called **High Coast**, built from scratch on three r186.1
as "a visual masterpiece with amazing lock piece and combo effects", from `main`, with a photo of
Höga Kusten as the reference (an overlook on lichen-crusted granite with an old pine and a trail
sign reading HÖGA KUSTEN, a sheer red-granite headland, a bay of pine islands, a sailboat, red
cottages with a flag on a near island, the sun low over the sea with its glitter road, golden
cumulus), and asked that more references be found on the web.

High Coast takes Mountain's registry slot, its Odyssey orb (orb 24 of the campaign, id 25 in the
data, now "The High Coast"), its chapter (4) and its song (a placeholder copy, renamed). `mountain`
is an alias of `high-coast` in `RETIRED_THEME_IDS`, so saved selections, collection grants and
Odyssey completions that name it now mean High Coast; the track key `Mountain` resolves to
`HighCoast`. The frozen V2 save table keeps `mountain` (PLAYBOOK §4.5).

To look at it: `npm run dev`, then `/playground.html?effect=high-coast&t=10&board=1`
(`hour` 0 golden hour … 5 afternoon; `event=lock|drop|clear|quad|twist|perfect|levelUp|release|over`
with `eventAge`; `combo=<n>`, `lift=<m>`, `b2b=<n>`, `locks=<n>`; `look=x,y,z,fov` for close-ups).
In the game: `/?unlockAll=1&skipIntro=1`.

## The subject

The High Coast (Höga Kusten, a UNESCO World Heritage site on Sweden's Bothnian coast) is the
highest coastline in the world: since the ice left it some 9,600 years ago the land has risen about
286 m out of the sea (the highest old shoreline is marked on Skuleberget's summit), and it still
rises about 8 mm a year. The wave-washed old shorelines show on the hills as bare rock and shingle
fields (klapperstensfält) of rounded beach cobbles high above the water; hilltops that stood above
the old sea kept their moraine and their forest ("kalottberg"). The bedrock is red rapakivi granite
(Nordingrå granite). Fishing villages of Falu-red boathouses (sjöbodar) sit on the islands; old
boathouses now stand far above the water the land has left. Sources: the World Heritage listing
(whc.unesco.org/en/list/898), Höga Kusten's own pages (hogakusten.com), Skuleskogen National Park
(sverigesnationalparker.se), the High Coast / Kvarken education pages on kalottberg
(highcoastkvarken.org).

**The theme's idea: the rebound, sped up.** Every line cleared lifts the land; the sea draws back
from every shore; wet rock and skerries come up out of it. That is High Coast's own physics, not a
reskin of the fleet's shared event devices (catalogue Part 0).

## The picture

The eye stands on a bare granite summit 152 m above the sea, its rim a dozen metres ahead. On a
knoll on the left an old Scots pine leans out over the view (long grey-brown plates parted by
deep furrows below, thin orange-red flaking bark above, limbs that run out level and turn up at
their ends, a crown of flat-topped needle plates with sky between them) beside a weathered
trail sign carved HÖGA KUSTEN with an arrow board VÄRLDSARV (World Heritage) pointing out over the
coast. Lichen-crusted boulders and mats of heather, crowberry and reindeer lichen lie on the
summit rock. Left: a headland whose east face is a 200 m wall of jointed rapakivi granite falling
in steps to a talus foot, its crown forested, its washed south flank stepped with shingle beach
ridges. Below: a bay strewn with skerries, a large pine island behind the card, a low island on
the near right with the hamlet (Falu-red cottages with white trim on stone plinths, boathouses
along the shore, a jetty, a flagpole with the Swedish flag), islands to the right, the high outer
archipelago, a lighthouse on a steep far island, the mainland's rounded blue hills to the left and
the open Bothnian Sea toward the sun. A fleet of sailboats reaches round loops of open water on
both sides of the card. Gulls wheel over the bay. Cumulus banks stand on the horizon, a lighter
deck drifts overhead and its shadows cross land and water.

## How the land is made

- **Plan** (`high-coast-plan.js`): the summit (a superellipse dome, rim ~12 m ahead, the knoll),
  the headland (a crest polyline; west side a rounded ridge, east side a plateau to a lip that
  wanders and zigzags every ~50 m along its vertical joints, then down in jointed steps — risers
  and ledges via `terrace()` — about 65° overall, to a talus foot), the islands as lobed domes with
  granite knolls, skerry fields (ice-polished whalebacks in cells, two in five holding a rock, most
  just under the sea: the rising land's reveal), the mainland's kalottberg hills, a sea floor.
- **Bake** (`scripts/high-coast/bake-coast.mjs`, ~40 s): evaluates the plan on three nested
  fields (near 1024² over 2.5 km, mid 1024² over 10 km, far 512² over 52 km), cuts two joint sets
  into the bare rock (grooves on slabs, ledges on faces), steps the shingle fields into beach
  ridges, settles the steepest posts a little, nests the fields, computes forest cover from the
  real slopes, drops the far land by the earth's curvature and writes
  `assets/coast-{near,mid,far}.png` (16-bit height RG, sky visibility B, forest A) + a manifest.
  `--preview=<dir>` ray-casts it on the CPU (8 workers, ~20 s); `scripts/high-coast/hillshade.mjs`
  draws it from above with the frame's edges. The composition was iterated this way first.
- **Runtime** (`high-coast-assets.js`): the PNGs are inflated by hand; the land is a fan mesh
  (bearings ±48° × log-distance 3 m–48 km) built in slices that yield to the page; far forests
  are lifted by their canopy in the vertex stage (beyond 2.6–3.6 km; nearer, the trees are real).

## The light

A whole midsummer day at 63° north (`high-coast-hours.js`), named by six stations: golden hour
20:45 (the reference: sun low right over the open sea), sunset 21:45 (the disc touching the sea),
the light night 00:00 (the sun at its lowest, 3.6° under the northern horizon, an afterglow band,
the cottages' windows and the boats' masthead lights lit, the lighthouse flashing), dawn mist
02:48 (sea fog lying on the bay), morning 06:30 (sun from the left, deep blue sea, the granite's
red at its brightest) and afternoon 16:36 (sun behind the eye). The sun walks the northern sky
from right to left through the night. Since 2026-10-18 the day is built like Sunset's (see
"A smooth day" below): one hour of the day runs through a timetable, the sun stands at its real
height for it, and the light never rests and is never switched. The wheel turns with the clock
alone (one station per 100 s, a day in 600 s) and a level-up adds a whole station on top, eased
over 5 s, always forward from wherever the light was heading; a new run keeps the light where it
is.

The air is an exponential haze integrated exactly along each ray plus a sea-fog layer on the
water; the sky is a function of direction (deep blue overhead, a clear lighter blue lower down, a
thin pale horizon band thickening toward the sun, the aureole) shared by the dome and the sea's
mirror. The land's shadows come from sun-visibility targets per field, re-marched only when the
sun has moved; the cloud deck's shadows drift across land and sea.

## What gameplay does

| Event | What happens |
|---|---|
| Lock | A gust — a cat's paw — sets out across the visible water beside the card on the lock's side and runs out to a boat of the fleet on that side, which **sets a spinnaker in the piece's colour** (it pops open, glows where the low sun shines through it, holds ~24 s, is doused). The gust ruffles the water dark and blue and glitters in the piece's colour where it starts, sun-white as it runs. |
| Hard drop | A wider, faster gust and a splash plume thrown up where it starts. |
| Clear | **The land rises**: the sea draws back (0.8 m a line since 2026-11-17, 2.4 before; eased over ~0.5 s), every shore widens, skerries come up, the newly risen band is bare, wet and gleams (gold toward the sun), seawater runs off the steeper risen faces in white threads, a foam line marks the waterline and sea mist breathes off the shores. The bare band dries from the top down over ~16 s. |
| Chain | Each link lifts more (+30 % a link, up to six); the lift approaches a 9 m ceiling (30 before 2026-11-17); the wind freshens (the fleet heels, the water sparkles) and the gulls gather low over the near bay. Between bursts the sea returns (time constant 26 s; 48 before 2026-11-17). |
| Chain break (after 3+) | A swell runs in from the open sea — long crests and surf along every shore — and the sea returns faster. |
| Four lines | **The great rebound**: the lift plus 6 m at once, the risen rock flaring gold, spray bursts off the shores on both sides of the card, the gulls lift off. |
| T-spin | The fleet comes about: every boat turns and heels the other way. |
| Back-to-back | The lighthouse burns steady and sweeps its beam through the haze. |
| Perfect clear | The wind dies: the sea lies glass-calm (the glitter collapses to a pillar, the islands mirror), then the breeze line returns from the horizon. |
| Level up | The day steps a station forward (it also turns with the clock) and the lighthouse signals once. |
| Game over | Dusk falls and the sea returns; morning comes back with the next run. |

Every reaction is closed-form in the theme clock or written into preallocated slots (gusts, motes,
the fleet's spinnakers), so `seek(t)` plus a fixed-step replay reproduces any frame.

## Quality tiers

Every tier keeps every part and every beat. Tiers scale the land fan (220×200 … 800×700), rock
detail near the eye, the sea fan, the ripple trains and noise layers, the mirror march that finds
the islands in the water (6 … 34 steps), single sun-sparks, the shadow targets, cloud layers and
banks, the number of trees (4,000 … 38,000), the near props and the mote pool.

## Decisions and traps

- **The composition was settled on the CPU first.** `bake-coast.mjs --preview` ray-casts the
  baked fields from the eye, and `hillshade.mjs` draws them from above with the frame's edges.
  The first plans failed in ways a GPU frame would have hidden behind lighting: the headland's
  root covered the left third, the cliff was seen edge-on, and the summit knoll stood at eye
  height. The fixes were a re-routed crest polyline and a superellipse summit 6 m below the eye.
- **The eye does not rise with the land.** A first build lifted the camera with the rebound,
  which moved the horizon and broke the frame on every clear. The sea falls instead
  (`u.sea = −lift`), and every shore, skerry and wet band follows from that one number.
- **The cliff.** A smooth heightfield face read as melted wax. The plan now cuts it into risers
  and ledges (`terrace(h, step, shift)`) with a zigzag lip. The land shades it in face space
  (`cliffFace`: the coordinate along the face, and height), with ledges every ~9 m, joints every
  ~14 m, a tone per block and ink streaks below the ledges.
- **The near rock's noise scale (the "crumpled paper").** `bakeNoise` packs lattices of period
  8 (r), 16 (g), 32 (b) and 64 (a) into one tile, so `texture(noise, xz / D)` has features
  D / period metres wide, not D. Every near-rock read was 8–64× finer than meant. The vertex
  relief and the hollows' mask drew centimetre spikes that the fan mesh (rows 0.15–0.5 m apart
  on the summit) could not hold. The reads are now sized by their channel: swells
  `r @ xz / 28` = 3.5 m with `.level(2)`, hollows in their dips, lichen crusts a span across,
  joints opening in metre runs. Only the swells and cushions move vertices; the grooves, tufts
  and grain bend the normal.
- **The mirror.** Islands in the water are found by marching the mirror ray over the baked
  heights (6–34 steps by tier, each 23–219 % longer than the one before). A per-pixel hit or miss at discrete
  steps drew stair-stepped edges, and the mirrored land was hazed twice, once from the eye to the
  land and again by the water's own aerial, so it read pale grey. The hit is now bisected
  (4 steps), a ray that grazes the land between steps fades in by its smallest angular clearance,
  and the mirrored land takes only the air between the water and the land. The land test is
  written once: one `Loop` of `mirrorSteps + 4` iterations marches, then spends the rest of its
  iterations bisecting. Inlined in two loops it cost 7 KB of GLSL. A laid-out `Fn` would have
  closed over the field textures, which r186 caches module-wide (invalid WGSL in a second build;
  `high-coast-shaders.test.js` guards it).
- **Ripples.** Coherent sine trains interfered into a lattice of fish scales. Each train's phase
  is now domain-warped by low-frequency noise, the trains have incommensurate wavelengths and
  headings, and noise layers ride on top.
- **Gusts.** A gust aimed beside the card first started behind the summit rock, invisible.
  `surfaceAt` lets near rock occlude (`near = 0.5`), and `waterSite` searches 28 rows up and down
  for open water. Eight gusts run in one TSL `Loop` over a uniform table; unrolled, they had
  pushed the sea's GLSL to 50.9 KB.
- **Shader budget.** The land's fragment was 62 KB with the Voronoi helper inlined at each call.
  As one laid-out `Fn` (`hc_cells`) it is 36 KB in WGSL and 45 KB in GLSL (cap 48 KiB).
- **The pine** (rebuilt 2026-10-13, `high-coast-pine.js`). The first crown was a flat pancake,
  the second a pile of closed noise-pushed icosphere lumps that read as broccoli, with spotted bark
  and glowing tube limbs. The tree is now a branching skeleton (ten limbs that run out level and
  turn up, two to five side shoots each, drooping dead stubs) carrying 50 flat-topped foliage
  plates. Each plate holds needle tufts drawn as two crossed alpha-tested cards; a tuft carries its
  plate's dome normal, its depth in the plate and its openness to the sky (traced on the CPU
  against the other plates), so a plate shades as a mass and glows at its thin edge against a
  low sun. The needle texture is a bottlebrush shoot drawn in code, and its mip chain rescales each
  level's alpha to keep the alpha test's coverage (alpha-tested foliage otherwise thins to nothing
  with distance). Since 2026-10-16 the scene pass is 4× MSAA from High up and the needles cut out
  by three's alpha-to-coverage there (the same threshold, sharpened to a pixel; captures showed
  no stipple), with the plain alpha test below High (docs/THEME_SCENE_ANTIALIASING_2026-10.md). Bark carries
  coordinates in metres round and along each stem with the seam turned away from the eye: long
  warped plates and furrows of varying width low down, papery orange flakes higher up. A patch of
  the summit round the tree multiplies in its shadow: each point's ray toward the sun is tested
  against the plates (flattened spheres) and the trunk, with darkening at the trunk's foot and
  under the crown. Boulders built from non-indexed icospheres showed facets and are merged
  (`mergeVertices`) for smooth normals. The 3D heath mats read as pancakes and were removed; the
  ground grows its own cushions.
- **Framing at every aspect.** A lens too narrow to hold the pine's trunk (−24°) cut its crown
  off at the left edge, so a sliver of crown floated in the top corner. `frameYaw` either turns
  the lens left until the trunk is in, or (portrait, which faces the sun) turns it right until the
  crown is out. Portrait also shifts the lens vertically (`projectionMatrix.elements[9]`) so the
  horizon and sun sit above the card while the camera stays level.
- **The wet film.** The risen band mirrors the low sky. Uniform, it read as sand. It is now
  patchy (water stands in hollows and runs off crowns) and subtler, so the band reads as wet
  granite with gold glints.
- **Palettes never pass through grey.** The golden-hour and dawn horizons were retuned when a
  unit test caught grey half-way mixes between neighbouring hours.
- **The heath.** Rescaled to its true size, the summit's ground cover first read as camouflage:
  three hues in hard-edged blotches of one size. The cushions now lie in the swells' dips as one
  mass that drifts from crowberry to heather over metres. Each tuft has its own light and shade,
  reindeer lichen is a pale fringe at the rim, and the lichen crusts sit closer to the rock's own
  tone.
- **The cumulus banks.** The billows' edge erosion added noise to the union's height even where no
  billow was (`top = 0`), so flat-shaded lumps grew anywhere on a bank's card and the card's
  rectangle cut them off with straight edges. The outward lumps now die off with distance from
  the nearest billow (`reach`), and billows keep a wider margin inside the card. The overhead
  deck's fine erosion and the cirrus's wisps had the same noise-scale fault: 40 m features at
  10 km drew white flecks and scanlines.
- **The lighthouse beam.** A long ribbon pointed near the eye folds into a wedge along the
  horizon and reads as a seam. The beam is now a soft shaft 2.6 km long that dies away
  exponentially, and it fades out as it swings toward or away from the eye; the lantern's glow
  carries that phase.
- **The lowest tiers keep the summit's form.** Minimal and Low have no near detail, and their
  summit read as flat tan sand. Every tier now has the swells (one read per vertex, three per
  fragment within 78 m) and the cushions in the dips (two reads). Detail tiers add the crusts,
  joints, crystals and tufts.
- **Determinism.** `seek(t)` reseeds the theme's random and resets the gulls and lighthouse. The
  session snapshot carries `beaconShown`, `levelUpAt` and `gustCursor`.

## Verification

All on the RTX 3070 laptop (`force_high_performance_gpu`) unless noted, through the
playground's batch capture and the real game on the dev server. Captures are under
`.cache/hc/` in the build worktree (not committed).

- **Playground, rounds 1–14** (`?effect=high-coast&t=…`): every hour, lock, hard drop, combo
  5, quad, perfect clear, night B2B, Minimal through Ultra, portrait 390×844 and an aspect-0.9
  window. WebGL2 (`forceWebGL=1`) matches WebGPU frame for frame. The batch capture logs no
  WebGPU validation errors; the only console lines are the blocked HMR socket and Electron's CSP
  notice.
- **The real game** (`/?skipIntro=1&themeValidation=1&unlockAll=1`, theme pinned, High):
  - **Play:** keyboard hard drops, then clears, a 6-link chain, four lines, a chain break and a
    level-up through the app's own event bus. The theme ran on WebGPU and on WebGL2
    (`forceWebGL=1`) with 0 dropped events. The display-limited loop held ~130 fps at rest and
    during the rebound on both. Hard drops set spinnakers (6 of 8 boats), the chain lifted the
    land 12 m, four lines took it to 14.3 m, and the level-up stepped the light to sunset.
  - **Quality and switching:** a live switch to Medium rebuilt in place. Leaving for Forest left
    no High Coast canvas behind.
- **The clock alone** (`highCoastFixedDt=0.25`, no clears, level 1, eight frames 50 s apart):
  the wheel moves 0.14 → 0.61 → 1.11 → 1.62 → 2.11 → 2.64 → 3.12 → 3.65, golden hour → sunset →
  light night → dawn mist → toward morning. The sun walks azimuth 25° → −78° and elevation
  4.8° → −5.5° → 19.7°. Unit tests pin the wheel's rest (0.15 at each end), the level step and
  the absence of grey half-way mixes.
- **The theme validator** (`scripts/validate-all-themes.mjs --theme high-coast`, which picks the
  theme through the real collection UI on this laptop's integrated AMD GPU): PASS, with 0
  lifecycle failures, 0 console errors and 0 process failures.
- **Rebuild in place:** a tier change at t = 153 s (place 1.53, sunset) resumed at place 1.62 at
  t = 162 s on Medium. The light carries on from where it was.
- **Gates:** typecheck, `ts-ratchet` (at baseline), `lint:ci` (611 errors against the 807
  baseline; the legacy Mountain files are gone), architecture fitness (resize listeners 26 <
  40), `audit:theme-lifecycle`, `check:boundaries`, `check:palette` (High Coast 0/7),
  `perf:budgets:gate`, `check:release-gates`, `npm run build` with the boot closure,
  `check:ip-strings` over `dist/` and `check:pages-artifact` all pass. The theme's 248 unit
  tests pass. The full suite's only reds when run alone are the two environmental ones known on
  pristine main: `tts-recorder-e2e` (symlink EPERM) and `odyssey-level-briefing` (this machine's
  Swedish number format).
- **Shader sizes (High, WGSL / GLSL fragment):** land 36.6 / 46.2 KB, sea 36.2 / 41.3 KB,
  cumulus 38.4 / 35.1 KB, all under the 48 KiB GLSL cap.
- **The pine's rebuild (2026-10-13, later that day):** four playground rounds on the 3070. They
  covered the full frame, close-ups of the crown (`look=-6,155,-19,46`) and the trunk
  (`look=-8.2,147.5,-19,20`), every hour, Minimal through Ultra, portrait 390×844, an aspect-0.9
  window and WebGL2. Shader sizes (High, WGSL / GLSL fragment): wood 13.0 / 13.5 KB, needles
  6.4 / 6.6 KB, shadow patch 4.2 / 4.6 KB. Tufts: 2,577 / 4,296 / 6,010 by props tier (built in
  about 40 ms). The needle texture's mips keep 15 % alpha-test coverage down to 4 × 4. The
  crown's right reach is +2.9°, so `PINE_FRAME.crown` is now 3.5°, and the phone portrait turns
  to 22.7°. In the real game the tree drew on WebGPU and WebGL2 with no dropped events: 131.7 fps
  at rest on WebGPU, and 131.2 at rest and 131.1 through the rebound on WebGL2. One WebGPU
  reading of 38.4 fps through the rebound was taken while the machine was busy with other work
  and is not a measurement of the theme.
- **The icon:** the old pine (re-baked after the pine's rebuild), the sign, the cliff and the
  bay, from `?effect=high-coast&t=10&quality=Ultra&look=-20.8,145,-97.8,52&locks=4` at 852×852,
  cut to a 512 px circle (contrast 1.14, saturation 1.24) and judged at 80 px.
- **Not done:** no physical phone, and no perf-lane GPU reading. The song is a renamed
  placeholder copy of Mountain's.

## A smooth day (2026-10-18)

The owner: "the light of the days just pops from dark to light … we need to make it more smooth
and natural. How can we make it feel more like the sunset theme?"

**What made it pop.** The old wheel had three switches. (1) It rested 15 % of each 100 s step at
each end, then turned the whole step in the middle 70 s on a smoothstep, so the light stood
still for 30 s and then moved at twice its average pace. (2) The sun's direct light was gated by
`sunUp = smooth(−1.2°, 1.5°, height)` while the station colours kept it at full strength, and
the height was a straight mix between stations. So the sun's light left the land, or came back to
it, within about 15 s of clock: three stops on the land in 15 s at sunset and at sunrise. (3) The
same gate drove the sky side too (the clouds' lit side, the sea's deep colour, the aureole, the
twilight wedge, the lighthouse beam's air), so all of it flipped in those same 15 s. Measured
over one day of clock (`reads()` in the unit test: the land, the sky overhead, the band toward the
sun and a cloud's lit side, after exposure), the worst moment changed the light at 0.35 stops a
second. Sunset's worst is 0.26.

**What changed (Sunset's model, kept to High Coast's stations and composition).**
- One hour of the day runs through a timetable: station k stands at place k, and a monotone
  cubic carries the hour between them, with extra knots that slow the day round its setting and
  its rising (the golden hour to sunset is one hour of the day in 100 s, the morning to the
  afternoon ten). Between stations the colours mix by the hour with Sunset's crossing
  (`lerp(t, smooth(t), 0.5)`), so the light is always on its way.
- The sun's height is the real one at 63° north on midsummer (50.4° at noon, −3.6° at
  midnight; it sets at 21:53 and rises at 02:07). Its bearing runs through the stations' own on
  a smooth curve, so the picture's composition is unchanged at every station.
- The direct light's strength comes from the height (`sunStrength`: gone at −1.2°, 63 % of its
  peak 5.2° higher), fitted to what the stations were authored with (within 6 % at every station),
  and `sunUp` is only the disc's last gate under the far shore. The station's `sun` colour is now
  its hue.
- A new uniform `day` (how far the sky is in daylight, from −4° to +3° of height) drives the sky
  side instead of `sunUp`: the clouds' lit side, the sea's deep colour, the aureole, the twilight
  wedge and the lighthouse beam's air. The clouds now keep the light a while after the land loses
  it.
- `TIMING.hourRest` is gone. The `hour=<place>` playground parameter means what it did (0 golden
  hour … 5 afternoon); fractions now run the day between stations.

**Numbers (clock only, level 1, one 600 s day).** Worst rate 0.35 → 0.10 stops a second (land
0.31 → 0.09, clouds 0.35 → 0.10). The sun's light takes 34 s to set (90 % → 10 % of its sunset
value; it took 15 s) and 36 s to rise. The sky's `day` takes 110 s to fall into the light night
and 68 s to come back. The light never rests: the old wheel held everything still for 30 s of
every 100; now something moves at every moment (by day the colours hardly change, but the sun
crosses the sky and the shadows follow it). A level-up's
worst moment is 3.0 stops a second (it was 10.3; Sunset's is 7.4). The land's shadow targets are
repainted on 4.4 % of frames at 120 Hz, as before. `high-coast-hours.test.js` pins all of it.

## Air, cloud and ground (2026-10-20)

Branch `feature/high-coast-overhaul`. A pass over what read as artificial in the whole frame.

| Before (morning) | After |
| --- | --- |
| ![before](high-coast-overhaul/day-before.jpg) | ![after](high-coast-overhaul/day-after.jpg) |

- **Cumulus that are heaps, not balls** (`high-coast-cumulus.js`). The banks' soft union was so
  tight (`SOFT` 0.018 bank widths) that every billow kept its own outline and its own
  terminator, so a bank read as a pile of spheres. The union is now 0.05 wide, so neighbours
  merge into masses; billows are larger and fewer small turrets crown the towers, which are
  columns that narrow upward and lean; the outline is cut by warped, folded noise, deeper toward
  the crown (cauliflower) and frayed at the sides; the creases between lumps stay greyer.

  | Before | After |
  | --- | --- |
  | ![cumulus before](high-coast-overhaul/cumulus-before.jpg) | ![cumulus after](high-coast-overhaul/cumulus-after.jpg) |

- **Aerial perspective** (`aerial`, shared by every surface). The day's haze was thin enough
  that islands three kilometres off kept their full colour (morning: 7 % of the light taken over
  3 km). The daytime densities are about doubled (morning 0.36 → 0.9, afternoon 0.42 → 0.95,
  golden hour 0.5 → 0.78, sunset 0.62 → 0.82), and the haze takes each colour at its own rate,
  blue first (`HAZE_SPECTRUM` 0.7 / 1.0 / 1.45): distance turns blue rather than grey, and the
  far land is seen through warmer light.
- **A forest, not trees on a lawn** (`high-coast-land.js`). The ground between the real trees
  was lit as an open field, so every island read as scattered pines on bright grass. Under the
  near forest the floor now lies in its canopy's shade (sun 14–54 % by how thick the cover is,
  sky 45 %); the raised canopy beyond about 3 km carries crowns a few metres across with dark
  gaps, faded to their mean where they are under a couple of pixels.

  ![forest](high-coast-overhaul/forest-after.jpg)

- **The headland's face** (`high-coast-plan.js`, re-baked). The lip's buttresses were a
  symmetric zigzag at a fixed 52 m and read as a drawn curtain. Each joint cell is now its own
  width (a stronger warp), its own depth (7–25 m), lopsided (a flat face on one side, a sharp
  re-entrant corner on the other), and one in six has opened into a gully. In face space
  (`cliffFace`) the sheeting ledges' spacing wanders, the vertical joints run through three
  ledges at a time and only in some columns, broad stains cross the face, and every line fades
  to its mean once it is thinner than a few pixels: the far islands' cliffs had drawn a brick
  grid.
- **The summit's granite.** The near rock read as smooth clay: its detail only showed inside a
  metre or two. Feldspar and biotite grain (2.5 cm, one read) now shows wherever a grain is wider
  than about a pixel, mid-scale roughness (0.16 m, from the reads the detail already made) breaks
  up the polished humps, the heath cushions carry twigs and a shaded rim where they meet the
  slab.
- **The hamlet's yard** is an unmown meadow (olive, seed-pale and damp-dark in drifts) rather
  than a bright lawn.

| Dawn mist |
| --- |
| ![dawn mist](high-coast-overhaul/dawn-mist.jpg) |

**Checks.** Playground on native WebGPU (RTX 5080 Laptop) and WebGL2: every hour, lock, four
lines, combo 5, Minimal, Low, High, Ultra and portrait 390 × 844, clean consoles. The 265 theme
tests pass, including the re-baked coast's checksums and the shader budget: the land's GLSL
fragment is 48.8 KB against the 48 KiB cap (46.3 KB before; the new detail reuses the noise reads
the shader already made). GPU p50 at golden hour, 1898 × 998: High 2.56 → 2.75 ms, Ultra 3.15 →
3.15 ms (the reference was main's High Coast on another session's server).

## Events and light (2026-11-14)

Branch `feature/high-coast-masterpiece`. The owner asked for an audit and for the theme to become
the game's most stunning, "all event effects impressive, varied and stunning". The audit (every
hour and every event captured from `main` first) found the picture strong and the events faint:
a lock was a patch of blocky dashes round a boat, a hard drop a plume a few pixels high, a twist
nothing the eye could find (the boats heel), a perfect clear a hard-edged slab of white where the
sun's road had been, the lighthouse a speck. The sea by day was one flat blue.

| Four lines before | Four lines after |
| --- | --- |
| ![before](high-coast-overhaul/events-quad-before.jpg) | ![after](high-coast-overhaul/events-quad.jpg) |

### What each event draws now

| Event | New |
| --- | --- |
| Lock | A **ring** of three crests opens where the gust sets out, its light the piece's colour (lifted, so a dark piece shows on dark water). |
| Hard drop | A **splash**: a column of spray with a crown thrown wide, a breath of mist where it falls back, a pair of rings with white water on the lead crest; its gust reaches the summit and the old pine leans and shivers (`u.gale`). |
| Clear | A **ripple of light** runs out from the middle of the bay, wider with every line and every link of the chain. |
| Four lines | The **great wave**: a swell front with a thin line of breaking white water and glints, from the bay out over the horizon in about five seconds (its radius grows by e-folds, so it crosses the near bay and the far islands at one pace on the screen). Everything it crosses stands for a moment in more of the light it already has (`waveLight` in `aerial`: gold at the golden hour, pale in the light night, a dark rock stays dark), the summit as it passes the eye, and the clouds catch it last. |
| Twist | A **whirl**: three spiral arms of ruffled water turning on the lock's side, and a ribbon of droplets wound up off its eye in three strands (a water devil), in the piece's colour. A twist that clears nothing: a smaller one. |
| Perfect clear | A wave of light runs out and **the glass spreads behind it**. The glass mirrors far more than ruffled water (the sea holds the sky), carries a drifting sheen of mother-of-pearl, heaves a little (so the sun's pillar is slivers of light, not a slab) and shows rings where fish rise. |
| Back-to-back | The **lighthouse's road**: its light lies on the water toward the eye as the sun's does. |
| Level up | The day steps forward **in time-lapse**: the cloud deck races 5 km in the five seconds of the turn, its shadows sweeping the islands. |
| Chain break | The swell that runs in is twice as steep, its surf wider. |

| Hard drop | Twist |
| --- | --- |
| ![hard drop](high-coast-overhaul/events-drop.jpg) | ![twist](high-coast-overhaul/events-twist.jpg) |

| Perfect clear, dawn | The light night, a back-to-back run |
| --- | --- |
| ![perfect](high-coast-overhaul/events-perfect.jpg) | ![night](high-coast-overhaul/events-night.jpg) |

### The picture

- **Glints.** The sun's glitter, a gust's ruffle and every crest are points of light laid out in
  the angles the resting eye sees (bearing, depression), a few pixels across at any range, each a
  round spot on its own beat (gotcha #203). The old cells were squares of water, which the
  grazing view drew as horizontal dashes.
- **Wind lanes and slicks.** The breeze lies on the bay in streaks drawn out along the wind, and
  what a pixel cannot resolve of the ripples now tilts its mirror up toward the deeper sky and
  lowers its reflectance: ruffled water is darker and bluer, the slicks between are pale lanes of
  the horizon's light.
- **Clear shallows.** Green water over pale rock (absorption 0.30 / 0.075 / 0.13 per metre), so
  every shore has a teal halo and the skerries still under the sea show before they rise.
- **The sun** stands in a corona (the dome only: on the water its image is the road).
- **Noctilucent cloud** in the light night: silver-blue fibres along the horizon over the rose of
  the afterglow, billows in patches of them.
- **Gulls.** Three rounds ride the updraught a hundred-odd metres off the summit's face, where a
  gull is a bird and not a pixel. Their wing-beat read `positionLocal.x`, which since r185 is
  metres across the bay: a flapping gull was thrown tens of metres apart (gotcha #65).

![day](high-coast-overhaul/events-day.jpg)

### Decisions and traps

- **Events happen in the open water of the mid-frame** (`sitePoint` y 0.42–0.62; lower down the
  summit's rim hid half of every ring). On a tall screen the card covers the bay, so they happen
  in the two margins beside its upper half.
- **An event reads no land.** The wave's centre (the water behind the card) is found by
  `update()` when the frame is laid out, not when a clear asks for it; a unit test holds a big
  clear to zero marches.
- **A small clear's ripple never cuts off a great wave** still crossing the bay; a second quad
  inside 1.2 s feeds the one running.
- **The time-lapse is a run, not an offset from the last level-up.** Read as
  `LAPSE_RUN · smooth(t − levelUpAt)` it stood at its full 5 km before the first level-up and
  jumped back to zero on each one: the whole sky teleported. It is now carried on from where it
  stands (`lapseFrom`, `lapseAt`), and is off under reduced motion.
- **Noctilucent cloud took three tries.** Sine-warped noise drew marbled paper; two crossing sine
  trains drew a plaid; what reads is one noise read stretched eight to one (fibres), one train of
  billows in patches, mixed toward silver-blue (added, it turned the rose to white).
- **Shader budget.** The sea's GLSL fragment went 39.8 → 51.3 KiB with the new terms, over the
  48 KiB gate. It is back to 47.5 by sharing work, not by cutting: every reader of the land asked
  for the same two field weights again (`fieldWeights(xz)` pins one pair per point, and the weight
  itself is one laid-out function), the lobe is one laid-out function for the sun and the
  lighthouse, and the white water reads the noise the shore foam already read. The land's went
  47.3 → 47.0 with the wave's light added.
- **Effect pools by tier.** A splash or a whirl takes a share of the pool (√(pool / 2048)), so
  Minimal's 256 motes keep the gesture.

### Checks

- Playground, private dev server, headless Chrome on the RTX 5080 Laptop at `maxFps=30`: every
  hour, every event at several ages, High, Ultra, Low and Minimal, WebGL2 (`forceWebGL=1`),
  portrait 390 × 844: consoles clean.
- The real game (`/?skipIntro=1&unlockAll=1&themeValidation=1`, theme switched to High Coast, a
  single-player run driven with real key presses): eight hard drops gave eight locks, eight rings
  and a gale of 0.64 at the pine; a four-line clear and a twist through the world drew the wave
  and the whirl; console clean on WebGPU.
- GPU time at rest, 1920 × 1080, High, timestamp queries at 30 fps, interleaved with `main` on a
  second server: golden hour 2.37–2.46 → 2.44–2.48 ms, morning 1.89–1.94 → 1.92–1.95 ms.
- Tests: `tests/unit/high-coast-events.test.js` (13) holds the new choreography; the theme's 296
  tests and the shader gate pass.

## Trees and houses (2026-11-17)

The owner asked for the close tree, then the distant trees ("get inspiration from Verdant Hills"),
then the small red houses. All three were the oldest geometry in the theme: a pole with painted
plates under fans of alpha cards, a forest of icosahedron blobs and lathe cones, and seven boxes
with windows painted on.

### What is drawn now

| Thing | Before | Now |
| --- | --- | --- |
| The old pine | built in JS: straight tube limbs, plates of 0.6–0.9 m cards | authored in Blender (`scripts/blender/high_coast/`, the Fall grove's branching library): a stout leaning bole with roots laid on the rock, fourteen crooked limbs, a bare silver limb and stubs, 2,141 needle sprays instanced on their sites, bark with relief |
| The forest | 22,000 instanced meshes (about three million triangles) | 22,000 sprites of four Blender pines, three spruces and three groups, coloured from a data sheet and lit through a normal sheet (44,000 triangles, one draw) |
| The hamlet | boxes with a gable roof | cottages with overhanging roofs behind white bargeboards, chimneys, porches, cased windows with glazing bars and doors; boathouses gable to the water with tarred doors and a slip; two huts; rowing boats; the buildings' shadows on the grass |

Files: `high-coast-tree-assets.js` (loader), `high-coast-old-pine.js`, `high-coast-forest.js`
(sprites beside the built meshes), `high-coast-cottages.js`, `assets/ATTRIBUTION.md`. A coast whose
tree files cannot be read (a failed request, a unit test) still draws the built pine and the built
forest: `HighCoastWorld.prepare` hands the world `trees` or nothing.

### Decisions and traps

- **The pine is authored in the frame it stands in**: +X the view's right, +Z toward the eye. A
  front elevation in Blender is then the game's picture, and `preview.view` renders it through the
  theme's own lens. The lens holds only its lower eleven metres, so the lowest limbs carry the
  fullest plates and nothing hangs below the horizon line of the frame.
- **Needles are a drawing on slim ribbons, not geometry** (gotcha #1601). Serrated blades read as
  leaves at every size tried; three ribbons crossed about each shoot, carrying the drawn bottlebrush
  the built pine already baked (`bakeNeedleTexture`, drawn bushier here), read as needles. Wide
  ribbons and a drawing dense enough to be solid at the first mip both read as blades again.
- **A crown is seen from below.** Lit like the land it was near black against the sky: it now takes
  the rock's bounce on its undersides and the sun that comes through the needles.
- **The roots follow the rock.** The bark's `_WOOD.y` says how far a vertex follows the ground;
  `seatOnRock` moves it by the summit's height where it stands when the tree is built.
- **The shadow on the summit is the old patch**: its casters are the crown's sprays gathered into
  52 plates (farthest-point seeds, four rounds of averaging) and the bole's line from the GLB.
- **Sub-pixel flakes sparkle.** The orange bark's flakes are finer than a pixel on the limbs: the
  pattern fades to its mean by `fwidth` of its own coordinate.
- **Sprites keep their proportions** (gotcha #1602). A far site stands for several trees; it gets a
  group's tile, stretched at most 0.85–1.35, never a single tree pulled wide.
- **House shadows lie in the land's own mesh** (gotcha #801): `yardPatch` rebuilds the land's posts
  over the yard with the land's arithmetic (a test compares the floats). Each building is a convex
  solid of seven planes; the lowest tier lays no shadows.
- **Tiers.** `sprays` is the share of the pine's sprays drawn (Minimal 0.35 … High and up 1), each
  kept spray a little larger; the lowest tier leaves the twigs out of the bark.

### Checks

- Playground, private dev server, headless Chrome on the RTX 5080 Laptop at `maxFps=30`: the six
  hours, the pine close and through the game's lens, the hamlet at four hours, the headland and
  the near island, High, Low and Minimal, WebGL2 (`forceWebGL=1`), portrait 390 × 844: consoles clean.
- The real game (theme switched to High Coast, a single-player run with real key presses): eight
  locks, a four-line clear and a twist with the new trees and houses in the frame, console clean.
- Tests: `tests/unit/high-coast-trees.test.js` (22: the pack on disk, the pine's data and reach,
  the sprites, the buildings, the shadow patch, the world with and without the authored trees);
  the shader gate builds every material with the authored trees at High and Minimal and with the
  built ones at High, WGSL and GLSL, under 48 KiB a stage.
- Not measured: frame time at full speed (the forest went from about three million triangles to
  44,000; the pine's needles are about 310,000 alpha-tested triangles at High).

## The ground (2026-11-17)

Asked next: "should we improve the ground as well? rocks, mountains, moss, grass, sand". Looked
at up close, three things were weak, and they are what changed; the meadow, the shingle and the
far ranges were left as they are.

- **Cliffs and every island's rock band swirled like plank grain** (gotcha #1603). The joints
  were drawn in a coordinate along the face taken from the slope's direction at each pixel, which
  is not one coordinate. They now stand in the rock: two sets of upright planes across x and
  across z, a face showing the set that crosses it; ledges come from the height. The faces read
  as sheeted, jointed rock.
- **The summit round the eye has a material of its own.** The land's shader is at its 48 KiB
  gate, so the summit's detail could not grow in it. The fan's nearest rows (within `SUMMIT.reach`,
  32 m: the plateau ends in a sheer drop about 25 m out) are drawn by `createLandMaterial(…,
  { summit: true })`: the same posts and the same index, split by draw range, so there is no
  seam; the summit's variant leaves out the shore, the forest, the meadow, the shingle and the wet
  band (none reach it: a test holds that on the baked coast) and adds crust lichens as round thin
  patches with rock between them (gotcha #1604: filled Voronoi cells read as crazy paving), a few
  fine cracks with moss in them, and the heath's sprigs one by one with the heather in flower.
  Everything it adds fades out between 20 and 29 m, so the two materials draw the same rock where
  they meet.
- **The boulders were buns.** They are erratic blocks now: the same rounded lump broken along
  seven joint planes, in the summit's own granite with its lichens on what faces the sky.

Checks: the six hours, High, Ultra, Low and Minimal (the two lowest keep the summit's cushions
only, as before), WebGL2, portrait, the seam close up: consoles clean. The shader gate builds the
summit's material beside the land's on both backends under budget. `tests/unit/high-coast-ground.test.js`
(4) holds the split, the summit's clearance on the baked coast and the boulder.

## The sea stays a sea (2026-11-17)

The owner: "the effect of the water getting lower while playing, sometimes I feel that all water
is gone … it feels weird." It was: the bays are shallow, so at twenty metres of lift the strait
below the summit is bare grey seabed and at thirty nearly all the near water is gone, and the
old numbers held steady play fifteen to twenty-three metres down. The better one played, the less
of a coast there was to look at.

The idea stays (every clear lifts the land); its range is now the one where the picture keeps its
water (`UPLIFT` in `high-coast-core.js`):

| | Before | Now |
| --- | --- | --- |
| A line | 2.4 m | 0.8 m |
| Four lines on top | 6 m | 2 m |
| Ceiling | 30 m | 9 m |
| The sea returns (time constant) | 48 s | 26 s |
| Steady play (16 lines a minute) | about 15 m down | about 3.5 m down |
| Fast play with quads | about 23 m down, peaks of 26 | about 6 m down, peaks of 7.5 |

At nine metres (the ceiling, which play approaches and does not reach) the hamlet's beach is
wider, the shallows turn turquoise and a few skerries stand out of the bay; the sounds and the
strait are still water. The run-off streams and the mist go by how hard a clear pulled in lines'
worth, not in metres, so they are as strong as they were.
