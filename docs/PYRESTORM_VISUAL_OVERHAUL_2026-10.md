# Pyrestorm — "the mountain that makes its own weather" (visual overhaul, 2026-10)

Total rebuild of the `pyrestorm` theme on three r186 (`WebGPURenderer` + TSL, with the WebGL2
backend as the fallback), replacing the classic `WebGLRenderer` + GLSL `ShaderMaterial` +
`EffectComposer` scene (`pyrestorm-shaders.js`, 1,577 lines, deleted). Same theme id, same
registry slot, same container (`#pyrestorm-theme`), same Odyssey orb; nothing to migrate.

## The picture

Night, from a high tephra ridge. Fifteen kilometres away a broken stratovolcano erupts: its
breached crater fountains fire hundreds of metres up, threads of lava run down its gullies, and
an older caldera wall (a somma) shoulders its left flank. Out of the breach a lava river runs
down onto a black plain and braids its way toward the eye, passing below the ridge; on the
right, a fissure burns in a low curtain of fire and sends its own river in. Above the summit the
eruption column climbs and bends downwind into a pyrocumulonimbus anvil that roofs the sky, lit
orange from below and charged with volcanic lightning (a "dirty thunderstorm"). Upwind, on the
left, the sky stays clear: stars and a faint Milky Way.

What the old theme was loved for is kept and taken further: the erupting volcano with glowing
lava channels down its flanks, the red storm with lightning, the embers. What is new: a real
landscape at a real scale (a 90 km country baked from height functions), lava as a surface
(distance-field channels with a flowing crust over an incandescent core), the column and its
anvil as lit volume, lightning with a leader and one return stroke, and an event language that
is the volcano's own physics.

### Composition (16:9, rest)

| Where | What |
|---|---|
| left third | the volcano (summit ≈ x 0.24, y 0.3), its flank streams, the somma on its left shoulder |
| above it | the column, leaning right as it climbs into the anvil |
| top band, left → right | the anvil's underside, orange near the column, darkening downwind |
| upper left | clear sky: stars, the Milky Way, the dusk's afterglow on the left horizon |
| left of the card, mid | the main river coming down out of the breach toward the eye, braided |
| right of the HUD | the fissure's curtain of fire (three vents along it) and its river coming in |
| bottom band | the two rivers swinging in to the bottom corners below the ridge's crags, cooled lobes beside them, embers rising off them; the eye's own slope with boulders |

Portrait turns the lens toward the volcano and looks up, so the summit and the column stand above
the card; 21:9 narrows the lens and shows the fissure whole.

## The palette

**The night (the watches).** Five palettes of sky, air, ash and lightning in hue order, walked
there and back along the line so a mix never crosses the wheel through grey:
ember dusk (crimson afterglow behind the volcano) → magenta night → violet night → indigo deep
night (most stars) → steel dawn (a rose glow rising on the right). **The night drifts with the
clock by itself: wheel = clock / 100 s + (level − 1), resting 15 % of each step at either end.**
A level-up steps it forward from where the last turn was headed (never back to a level's "own"
watch after a long run); a new run keeps the light where it is; a rebuild in place keeps both.

**The fire.** A blackbody ramp (dull red → orange → yellow → yellow-white), the same everywhere
lava, spatter, bombs and the fountain burn. The lightning takes the watch's colour (lilac,
violet, ice blue).

**The pieces** (solid fused tiles; `npm run check:palette` 2/7 in band; worst pair under
colour-vision deficiency ΔE 16): I lightning lavender `#C9B5FF`, O sulphur `#F4C430`, T
incandescent orange `#FF6A1F`, S ember crimson `#C21E3A`, Z storm blue `#2673E6`, J olivine
`#33B07A`, L ash white `#EDE6DA`; garbage cooled basalt `#2B2422`.

## The event language

| Event | What the volcano does |
|---|---|
| Lock | A Strombolian burst: the crater glows up and throws incandescent bombs (three for each of the piece's cells), leaning the way the piece locked (left columns left, right columns right); each draws its whole arc as a glowing trail, splashes where it lands on the cone and lies there as a cooling ember, tinted a little by the piece's colour; sparks spray from the mouth and a puff of hot ash climbs into the column (second pass, below) |
| Hard drop | A bigger, higher burst (more bombs the further the piece fell), a stronger glow, sparks, and a tremor: the crust tears open along every channel for a moment |
| Clear | One cloud-to-ground bolt out of the column per line, staggered; a higher row strikes higher up the cone, the floor rows strike the plain; each strike scorches the ground and lights the column from inside; the fountain kicks |
| Chain | The storm charges: spider lightning crawls along the anvil's underside, more often as the chain grows; the fountain climbs and the column's foot burns hotter |
| Chain break (peak ≥ 4) | The charge goes in one great branched discharge from the anvil to the summit |
| Four lines | A Vulcanian blast: the crater flashes once, a shock front races out through the column and the anvil, flashing the ash pale where it passes (gone within a second and a half), a ring of bombs, the fountain jets to twice its height, a glowing surge rolls down the breach, then the bolts and a discharge |
| T-spin | The crater blows a vortex ring (a hot inner ring inside a sooty outer one) that rises and widens beside the column |
| Back-to-back | St Elmo's fire: a violet corona on the summit while the run lasts |
| Perfect clear | Sheet lightning sweeps the whole anvil from the head downwind; a crown of four bolts round both flanks of the summit; the fountain at its highest |
| Level up | The night moves on a watch (it also drifts by itself, above), the fountain kicks and a bright surge of fresh lava runs down every channel from the vents with a glowing wake behind it |
| At rest | The storm lives: a dim glow wanders inside the cloud near the column's head (under 1 Hz, swelling and fading), and every four to nine seconds a spider bolt crawls along the anvil's underside |
| Game over | The eruption sinks to a glow; it wakes with the next run |

Fleet clichés avoided (catalogue Part 0): no ring from the board's foot, no blades of light from
the card, no hush-then-flare, no spiral round the card, no generic camera jolt. Kept on purpose: the hour
wheel (Olov's standing requirement that a theme's light drifts with the clock) and Pyrestorm's
own motifs (a volcano, eruptions, lightning in a red storm, ash), which the catalogue already
reserves for this theme. (Since 2026-10-26 the ridge does shake, at Olov's request, but each shake
has its cause in the scene: the ground's thud, the thunder, the blast's air wave. See the third
pass below.)

Photosensitivity (WCAG 2.3.1, self-imposed): lightning is one stroke with an exponential decay,
never a strobe; the only frame-wide flashes are on four lines and the perfect clear, small and
eased; a lock or a chain step never flashes.

## Tech

Module split (`src/themes/pyrestorm/`): `core` (three-free constants, height functions, rivers,
column, pieces, timings), `hours` (the watches), `bake` (lava network, noise, lattice, billow
atlas), `tsl` (uniform bag, readers), `land` (fan + cone meshes, the lava surface), `sky`,
`anvil`, `plume` (the column as a ray-marched volume), `smoke` (CPU-sorted event puffs), `fume` (the fissure's fume
and the anvil's ash fall, as noise sheets; second pass), `bolts`, `fire` (jets, bombs, motes), `world`, `post`,
`quality`, `composition`, `director`, `theme`, `tetrominos`; the playground effect
`src/playground/effects/pyrestorm.effect.js` mounts the same world and post.

- **The land** is two meshes from one CPU height function: a polar fan round the eye (rows
  spaced exponentially, so the screen-space density is even from the eye's feet to 82 km) and
  the volcano's own ring mesh (dense round the summit), its outer rings dipped under the plain.
  Normals and a hollow/crest shade come from the grid's neighbours; one height evaluation per
  vertex, baked in slices inside `PyrestormWorld.prepare` (about 1 s at High in Node).
- **The lava** is baked once per page into two nested RGBA8 fields (near 18 km at 17.6 m,
  far 36 km at 35 m): distance to the nearest channel's centreline, its half-width, its heat, the
  glow it throws on the land; plus a second texture of the flow heading, kind and arc length. In
  the shader a pixel-width antialiased distance test draws a crisp channel at any range (a
  sub-pixel thread still burns as a line), two scales of crust drift downstream through a
  two-phase flow map, seams glow, and a blackbody ramp gives the colour.
- **The column** is a volume. A closed tube round its curved axis (reaching 700 m below the vent,
  so the foot rounds off inside the crater) is the proxy; each front face starts a ray that
  marches through the ash (12 steps at Minimal … 40 at Extreme, stopping once it is opaque). The
  density is the column's round body with billow noise heaving its surface into cauliflower lobes;
  the noise lives in the column's own frame (across in widths, along in widths travelled, a cubic
  fitted once to the axis), advected up the axis, so the lobes climb, grow as the column widens
  and never shear. Light at a sample: the crater's fire from below, reddening and fading with
  height, shadowed by one density tap toward the crater (lobes turned to the fire burn, the folds
  between them go dark); the night sky from above (one tap up); the lava's wide glow and the
  lightning once per ray; the blast's front; the incandescent foot. The axis is solved per sample
  from the height and two Gauss-Newton steps against the CPU's `columnPoint`. The density is
  pinned (`.toVar()`) where it is made, so each of its three uses is emitted once (the fragment is
  ≈ 28 KB of WGSL).
- **The anvil** is one sheet seen from below with lumps, mammatus pouches (Medium and up), the
  same lights, and sheet lightning on a perfect clear; the column's volume runs up into its head.
- **Event smoke** (the T-spin's vortex ring, the four-line surge) is an instanced pool of puffs
  placed on the CPU each frame and sorted far to near (premultiplied "over"), each sampling a heap
  from a baked 4×4 billow atlas, its edge soft over the heap's outer third and its normal bent
  toward the body it belongs to (the ring's outward side), so the puffs light as one mass.
- **Lightning**: eight slots of three uniform rows; each bolt is a channel plus branches built in
  the vertex stage from a seed (three octaves of piecewise-linear noise), a few pixels wide at any
  range; the CPU mirrors the envelope to light the land and the cloud.
- **Fire**: the crater's fountain and the fissure's curtain loop in closed form (the fountain's
  height scales each arc's rise, never its period); bombs, sparks and splashes are thrown into a
  ring buffer and flown on the GPU; ash drifts past the eye, and a few embers climb off the two
  rivers where they reach the bottom corners.
- **Post**: one scene pass, a hue-preserving bloom (Medium and up), and one output pass with
  heat shimmer over whatever burns (masked by the bloom), calm zones over the card and HUD, a
  hue-preserving filmic, a night grade, vignette, grain.
- Six tiers (Minimal … Extreme) cut counts and detail, never a feature or a beat.

## Traps met (each cost at least one capture round)

- **The plain was invisible.** The grid builder wound its triangles clockwise seen from above, so
  every face of the fan and the cone pointed down and the default `FrontSide` culled them; only
  faces steep enough to turn toward the eye survived, and the sky showed through the plain as a
  flat pink sheet. A probe that printed each triangle's normal against the direction to the eye
  found it (`(c − a) × (b − a)` had `y < 0`). The SKILL table's winding row (#118) is the same
  family.
- **Nothing additive drew.** Bolts, fountain, bombs and motes wrote `vec4(rgb, 0)` with
  `AdditiveBlending` but without `premultipliedAlpha = true`; three's non-premultiplied additive
  blend multiplies by the source alpha (0). SKILL #90.
- **Lightning as confetti.** Each bolt is a ribbon whose side vector came from each vertex's screen
  tangent; where the jagged path turned back on screen the ribbon twisted, half its quads faced
  away and were culled, leaving scattered dashes. `DoubleSide` plus a side vector oriented with
  the stroke's overall direction (new SKILL row). Motion-aligned streaks need `DoubleSide` too.
- **`EYE.x + node`.** A JS number plus a TSL node is string concatenation: the motes' vertex
  shader read `0[object Object]` and failed only on the WebGL2 backend (found by a SwiftShader
  capture, new SKILL row).
- **Square smoke.** The first billow atlas let fBm "lumps" lift the height outside the heap, so
  every puff quad showed as a soft square; lumps now apply only inside the heap and the tile has
  a clear border (and no mips, which bled one heap's tile into the next).
- **Bubble wrap.** A column of puffs read as a pile of balls through five capture rounds: each
  heap's alpha edge was a sphere's height profile (a step), and every per-heap term (its
  thickness, its normal) drew a rim round it, dark or bright. Cauliflower atlases, erosion, size
  hierarchies, soft edges and bent normals each helped and none was enough. The column became a
  ray-marched volume (above); puffs stay only for brief event smoke, softened and lit by their
  body's normal. Two traps on the way: a per-ray value first built inside the march's `If` is
  emitted there (read unassigned after the loop; the lightning loop ran per sample), so every
  per-ray value is pinned with `.toVar()` before the loop; and a proxy that ends at the vent
  draws the plume's foot as a glowing box.
- **A density written nine times.** A TSL node read inside several `If` scopes is re-emitted in
  each; the plume's density (three noise taps, a Newton solve) appeared three times per use.
  Returning it `.toVar()` cut the fragment from ≈ 30 KB to ≈ 17 KB with one tap loop, ≈ 28 KB
  with the three uses inline.
- **A broken column on WebGL2 only.** Running the sample and its two light taps through a small
  loop nested in the march (to write the density once) rendered correctly on WebGPU and on
  SwiftShader, but through ANGLE's D3D11 translation on the RTX 3070 the column's lower half
  vanished and the bend smeared. Back to one loop with the three uses inline (pinned).
- **Twenty slow frames in the bake.** On the lifecycle validator (software rendering, 1080p) the
  theme's start ran past the manager's 20 s limit. Nothing was rendering: the bake breathed with a
  `requestAnimationFrame` after every slice (about twenty times) and each breath waited out a
  software frame of the previous theme. The bake now works at least a frame's worth between
  breaths and twice as long as the last breath took (`bakeSliceMs`), so a slow page costs it a
  few breaths; the start fell from 21 s to 5 s there.
- **The moon beside the crater.** The blast's shock front was first a shell round the crater,
  brightest at its silhouette: against the clear sky it drew a pale disc, then (torn and banded)
  a pale crescent. The shell is gone; the front shows only where it passes through ash (the
  column's volume, the event puffs, the anvil), as condensation would.
- **Headlights.** A level-up's surge added up to 0.7 to the lava's blackbody temperature; the near
  river ends went white and bloomed. The surge adds 0.2 and the temperature tops out at 0.82.
- **The anvil under the frame's top edge.** With the wind blowing away from the eye the anvil sat
  above the frame and behind the card; the wind now blows to the eye's right and the anvil runs
  away downwind for sixty kilometres, so in perspective it roofs the right-hand sky down to the
  far horizon.
- **The summit behind a phone's card.** Looking UP on a portrait screen put the summit below the
  centre, inside the card. Portrait looks down so the summit stands above the card, and between
  portrait and square the summit goes round the card's top-left corner (first left, then down),
  checked at every aspect against the fallback layout (`tests/unit/pyrestorm-world.test.js`).
- **A quality change turned the night back.** A rebuild in place made a fresh wheel; the
  levels gained were lost. The world now exports its wheel, level and eruption state and the new
  world imports them (pinned by a test).

## Verification

- **Unit tests:** eight files, 275 tests (`tests/unit/pyrestorm-*.test.js`: core, bake, hours,
  world, director, theme, shaders, playground). They pin the night's drift with the clock at any
  level, the session hand-over across a rebuild in place, the composition at every aspect against
  the fallback layout, the storm's life at rest, the flash rate limit, the bake's slices, and
  build every material for both backends without a GPU (no WGSL var read where it may not have
  been assigned).
- **Full suite:** 884 of 893 files and 17,523 tests pass. Of the nine failing files, seven pass
  when run alone (bake-time guards and timeouts under the full run's load: Rainbark bakes, Serenity
  Warp, Odyssey forest / cloud field / bake loader, the URL catalogue); the other two are this
  machine's known environmental reds (the Swedish-locale number in `odyssey-level-briefing`, the
  symlink `EPERM` in `tts-recorder-e2e`).
- **Gates:** typecheck, the TS ratchet, the lint ratchet (no new errors), architecture fitness,
  the theme lifecycle audit, import boundaries, the palette check, performance budgets, the
  production build with its boot closure, the IP-string, Pages-artifact and release gates: all
  pass.
- **Shaders:** every material builds for WGSL and GLSL in Node with no warnings (land fragment
  ≈ 14 KB, plume ≈ 28 KB, anvil ≈ 10 KB).
- **Lifecycle:** `scripts/validate-all-themes.mjs --theme pyrestorm` passes (0 lifecycle failures,
  0 console errors, 0 process failures; software rendering, start ≈ 5 s).
- **Phone:** `scripts/validate-mobile-webgl2.mjs` passes at Low and Minimal (software WebGL2,
  portrait and landscape; [sheet](pyrestorm-captures/phone.jpg)).
- **Pictures:** every event, the five watches, the six tiers, 21:9, square, portrait and the
  WebGL2 backend were captured on the RTX 3070 with clean consoles
  ([events](pyrestorm-captures/events-1.jpg), [more events](pyrestorm-captures/events-2.jpg),
  [the column](pyrestorm-captures/column.jpg), [watches](pyrestorm-captures/hours.jpg),
  [tiers](pyrestorm-captures/tiers.jpg), [aspects](pyrestorm-captures/aspects.jpg)). The column
  close-up was re-shot on both backends after the last plume change and they match.
- **Real game** (Electron on the dev server, the theme pinned, 1584 × 813): WebGPU at High
  130.7 fps at rest and 128.6 fps through four lines; the WebGL2 backend 130.6 / 131 fps (the
  display's cap). Locks, hard drops, clears, a chain and its break, four lines, a level-up, a live
  High → Medium rebuild (the night carried on, 1.43 → 1.51) and leaving the theme (0 canvases
  left) all ran with no errors ([sheet](pyrestorm-captures/ingame.jpg)). Measured before the last
  two plume changes, which only remove duplicated shader code.
- **The night turns with the clock alone** (real game, `pyrestormFixedDt=150`, no line cleared,
  level 1 in every frame): the wheel went 0.13 → 2.91 in 290 s of theme clock, ember dusk →
  magenta night → violet night ([strip](pyrestorm-captures/clock-ingame.jpg)).
- **Not measured:** a physical phone, the perf lane (ADR-0016), multiplayer and Infinity layouts.

## Second pass (2026-10-21): bursts you can see, lava with a crust, air that burns

From the ridge the eruption is fifteen kilometres away, and at that range the first build's
events and surfaces did not read: a lock's Strombolian bombs flew under real gravity and crossed a
pixel or two a second inside the crater's white glow (a single lock showed nothing at all), the
fountain was a fuzzy sprinkle, the far lava streams were dashed lines, the near rivers were
blotches, and the air over the country held nothing but haze.
([before and after](pyrestorm-captures/pass2-before-after.jpg))

| Part | Now |
|---|---|
| Lock | Each bomb draws its whole arc over the last 0.7–1.3 s as a ribbon (its position in closed form at every row of the strip, so the trail is a true parabola, a hot clot at its head). Bombs fly under a time-lapsed gravity (`BOMB_G` = 300 m/s²) and climb 150–1100 m before falling 0.6–2.4 km out on the cone, and each one leaves an ember that lies glowing where it lands and cools for seconds, so steady play peppers the upper cone. A spray of fast, dragged sparks leaves the mouth, a puff of hot ash climbs into the column, and the crater glows up (`u.burst`, eased: it swells fast and fades slowly, so locks as fast as frames hold a steady glow under its cap instead of strobing) through the crater's own light on the cone, the column's foot, the smoke and the anvil |
| Hard drop | More bombs (by how far the piece fell), higher, and a stronger glow; the crust still tears open |
| Fountain | Time-lapsed too (`JET_G` = 52 m/s²) and drawn with a long exposure (0.2 s streaks whose light is spread along them), so it visibly climbs and falls: a near-upright jet that falls back into the crater and a third of its spatter thrown wide in arcs that fall out down the cone. Its glow is a narrow column, less white; a burst swells its halo, not its heart. An apron of fresh spatter glows in clots round the crater, wider as the fountain climbs |
| Lava | A baked crust (`bakeCrust`: a tileable Voronoi network, R the exact distance to a crack) dragged downstream by the flow map, faster mid-channel than at the banks. Two scales: rafts about 120 m across floating in lanes of open lava, and plates about 30 m across on them with hairline cracks, each plate its own age, its rim glowing dull. The light of plates and cracks is mixed, not their temperatures, so a far river averages to a dimmer orange, never to dull red. Bright seams along the banks once a channel is wide on screen. Threads too thin for a crust burn steady (the old beads read as dashes). Levees crack in cooling joints from the same network |
| Fume | The fissure's three vents breathe gas and steam: per vent a tall narrow sheet and a short wide one, turned about their upright axis to the eye, a column profile widening with height, billows from two octaves of the lattice noise read in the plume's own frame and carried up it, leaning downwind, lit orange from below by the vents' fire and river (`pyrestorm-fume.js`) |
| Ash fall | Five curtains of ash hang from the anvil's near underside in the right-hand sky, streaked and falling, ragged where they thin out, lit at their tops by the anvil's glow and from inside by its lightning |
| Anvil | The underside's relief is lit by its slope toward the column's burning foot (the slopes exaggerated: at this range the true ones barely turn the normal), so the lumps and pouches stand out from the folds between them |
| Air | The haze reads the lava's wide glow at three places along each line of sight (one read lit only what lay two thirds of the way out) |
| Column | No ash below the crater's rim (≈ 330 m over the vent): see the traps |
| Post | 4× MSAA on the scene pass from High up (`sceneSamples`, as the other themes); the heat shimmer only in the low part of the frame, with two incommensurate waves |

### Traps met

- **Every arc was a wavy line.** Bomb trails came out as sine waves; widening and softening them
  (a sub-pixel core stair-stepping was the first guess) changed nothing. It was the post's heat
  shimmer: wherever the bloom said something bright lay just below, the scene was read through a
  regular wobble with a 15-pixel period, and a thin bright line in the sky (an arc, a bolt) wobbled
  into a wave. The shimmer now lives only in the low part of the frame (over the near lava) and
  sums two incommensurate waves. New SKILL row.
- **A curtain of ash down the breach.** The column's proxy tube (radius 0.8 × its width) is wider
  than the crater, and each ray starts at its front face with no depth test per sample, so ash down
  inside the crater was drawn over the near rim and, through the breach, hung down the notch like a
  grey curtain. Fading the density below the vent was not enough (a ray climbs as it crosses the
  tube); it fades below the rim (`RIM_LIFT`). New SKILL row.
- **Far lava went dull red.** Plates and cracks mixed by temperature and then lit through the
  blackbody ramp average to a cool red; mixing their light (two blackbody reads) keeps a far river
  orange. New SKILL row.
- **The bombs broke the WebGL2 build.** Two blackbody calls inside nested `select`s failed in the
  GLSL builder (`addToStack` of undefined) while WGSL built: the SKILL row of 2026-10-09. One
  temperature and one gain chosen per kind by masks, one blackbody read.
- **Fume as puffs was bubble wrap again.** Looping puffs over the vents read as a few brown balls,
  as the first build's column did; sheets with noise in the plume's own frame read as fume at once.
- **Embers as squares.** A landed ember is a streak with no motion, a square quad, and the streak's
  end fade drew it as a square on a phone's close lens; a still ember takes a round profile.

### Verification

- **Unit tests:** `tests/unit/pyrestorm-*.test.js`, 282 tests (four new: the crust tiles, each
  plate has one value and changes only across a crack, a lock's embers lie where and when its
  arcs come down, the crater's glow rises, fades and holds steady under its cap through locks
  as fast as frames). Every material, the fume and the ash fall included, builds for WGSL and GLSL
  at High and Minimal with no warning, no NaN and no var read before it is assigned.
- **Gates:** typecheck clean; the lint ratchet at its baseline; these files lint with no errors and
  fewer warnings than before (59 → 55).
- **Lifecycle:** `scripts/validate-all-themes.mjs --theme pyrestorm` against a private dev server:
  PASS (0 lifecycle failures, 0 console errors).
- **Pictures:** every event, both backends, Minimal, Ultra and a portrait phone frame, clean
  consoles ([a lock at 1080p, 0.15 → 5 s](pyrestorm-captures/pass2-lock.jpg),
  [events](pyrestorm-captures/pass2-events.jpg),
  [WebGL2, Minimal, portrait, Ultra](pyrestorm-captures/pass2-backends-tiers.jpg)). Captured in a
  hidden Electron window against a private Vite server; Electron 38 needs the harness-only swizzle
  shim (PLAYBOOK § 5.6).
- **GPU time** (RTX 5080 Laptop, the playground's demo loop at 1920 × 1080, GPU timestamps, p50 of
  two alternating rounds each, a shown window parked off-screen): High 0.85 → 1.2 ms (most of it the
  4× MSAA), Medium 0.75 → 0.77 ms, Minimal 0.49 → 0.56 ms. The frame stayed at the display's cap
  (5.5 ms) in every run.
- **Not measured:** a physical phone, a weaker GPU, the perf lane (ADR-0016), real gameplay beyond
  the lifecycle validator.

## Third pass (2026-10-26): the ridge shakes

Olov: "in the pyrestorm theme we can have small subtle camera shaking as game playing event
effects. implement that in the best possible way!"

The eye stands on a ridge fifteen kilometres from the eruption, so a shake there is something the
ground or the air brings to it, never a generic punch of the lens. Each beat that shakes the view
has its cause in the scene, and the sizes stay at the edge of noticing: a hard drop or a
thunderclap moves the frame a pixel or two at 1080p, the blast a few.

| Event | What the ridge feels | Size (median peak, px at 1080p) |
|---|---|---|
| Lock | Nothing: a Strombolian burst fifteen kilometres off is not felt | 0 |
| Hard drop | A thud through the ground: the view sinks with the slam and springs back once (40 ms to its peak, one smaller bounce), with a short tremble; the further the piece fell, the harder | 0.75 (2 rows) … 1.65 (full height) |
| Clear | Each ground stroke's thunder, once its sound has crossed the plain (time-lapsed like the bombs' gravity: 45 km/s, so 0.15–0.33 s after the flash): a short tremble and a little roll. A stroke on the near plain (a clear on the floor rows) is closer and louder than one high on the cone | 0.8 (far) … 1.3 (near) |
| Chain break | The discharge's thunder, the loudest stroke | 1.6 |
| Four lines | The ground jolts at once; the blast's air wave reaches the ridge 0.32 s later, knocks the view up and rolls on; then its bolts' thunder | 2.7 (the blast); the whole sequence at most 4.3 |
| T-spin | The vortex ring's soft whump: a small roll | 0.6 |
| Perfect clear | A slow swell and roll of the ground under the crown's cracks | 2.2, plus the crown's thunder |
| Level up | The mountain groans as fresh lava surges down every channel: a slow sway (1.7 Hz) that swells in over 0.7 s | 1.9 |
| Fever | Its own strokes and pours of lava shake the ridge at half strength; every new hit is up to 25 % stronger | — |
| Reduced motion | Nothing at all | 0 |

**How.** `pyrestorm-shake.js` (three-free) holds it all. Three bands of motion, each an
accumulating `Swell` (shared/swell.js) times a smooth gradient noise on the world's clock: the
tremble (~9 Hz: a crack, a thud), the roll (~3.4 Hz: thunder rolling, the blast's after-shake) and
the groan (~1.7 Hz, slow to swell: the lava). Every hit adds to what is still shaking and never
restarts it; the noise runs on the clock rather than from each hit, so overlapping hits never
jump. Kicks are the directed part, one analytic damped bounce each (the slam, the air wave), the
same shape every time. The whole is a pure function of the clock and the hits: a seek or a
fixed-time capture lands on the same pose at any frame rate. Units are fractions of the viewport's
height, as in shared/camera-breath.js, so the size is the same at every aspect and lens; a soft cap
holds any axis under 6 units (6.5 px at 1080p) however hard it is hammered. The world applies it in
`updateCamera`, after the breath, as small turns and a roll of the view (`applyShake`): at fifteen
kilometres a shaken eye that moved would move nothing. `pose()` sets the rotation afresh each
frame, so nothing winds up. Events then aim through the shaken camera; at under a quarter of a
degree that changes nothing that matters. Every amount is in one table, `RIDGE`.

**Why not the shared camera rig's shake** (shared/camera-rig.js): it is max-hold (a weaker shake
is dropped, never added: the open follow-up from the surge pass), its sines restart with every
hit, it translates and re-aims (which at this range does nothing), and its ladder runs 5–33 px,
not subtle.

**Playground:** `shake=0` holds the view still with everything else as usual (A/B captures);
`eventAt=<s>` pins an event on the clock, so seeking frame by frame films it.

### Verification

- **Unit tests:** `tests/unit/pyrestorm-shake.test.js` (16: each cause's size and timing, the
  thud's one bounce, thunder never before its sound arrives and louder near, the blast's ground jolt
  then air wave, no frame-to-frame pop over 2.6 px, accumulation, the fever's lift, the cap under
  hammering, frame-rate independence, reduced motion records nothing); eight in
  `pyrestorm-world.test.js` (twin worlds, one given the event: no shake at rest or from a soft lock,
  a hard drop settles back exactly, thunder after the stroke, floor-row strokes nearer than high
  ones, the blast the hardest and under the cap, a level-up groans and a restored level does not,
  reduced motion holds every event still, a seek replays the same shake); two in
  `pyrestorm-playground.test.js` (`eventAt`, `shake=0`). All Pyrestorm tests pass (325).
- **Playground, WebGPU** (RTX 5080 Laptop, Electron 44, 1920 × 1080): each cause at its peak
  against `shake=0`, the picture's shift measured by block matching against the shake the world
  reported. They agree within 0.2 px, e.g. four lines at +0.8 s measured (−1.81, 1.06) px against
  (−1.59, 1.06); a hard drop at +45 ms (−0.33, 1.62) against (−0.26, 1.52); a clear's thunder
  absent at +0.28 and +0.33 s and (0.12, −1.10) against (0.16, −1.16) at +0.40 s. No console
  errors. Four events filmed frame-exact at 60 fps with the mock board (`eventAt`); the films'
  frame-to-frame steps follow the reported shake.
- **Real game** (Electron, private dev server, Single Player, WebGPU High, 1600 × 900): six
  keyboard hard drops peaked at 1.95 px (the window is 900 px high); with Reduce motion on, four
  more hard drops moved nothing (0 px over 1,038 frames); no console errors.
- **Cost:** no GPU work: three small rotations of the camera a frame, a few exponentials and nine
  noise reads on the CPU.
- **Not measured:** a physical phone, local multiplayer (four boards' hard drops ride up under the
  soft ceilings), and how it feels over an hour of play (the `RIDGE` table holds every amount).

## Fourth pass (2026-11-18): the living pass

Olov's brief: audit everything that makes up the theme, raise it to one of the most stunning in the
game, make it vary over time so it never looks the same for long, give every event an effect of its
own with the biggest moments the most spectacular, and keep the game smooth and easy to read.
Blender was offered for assets.
([before and after](pyrestorm-captures/living-before-after.jpg),
[in the game](pyrestorm-captures/living-ingame.jpg))

### The audit (what main looked like)

| Part | Finding |
|---|---|
| Land | A black silhouette: lit only where it burned, so the cone, the plain and the eye's own slope had no shape, and the bottom fifth of the frame was empty |
| Lava | One flat orange from bank to bank, the same from the vent to the eye |
| Fountain, fissure | The fountain a sprinkle of sparks in a soft blob; the fissure three small sparklers |
| Sky | Stars of one size and a faint smudge of Milky Way; nothing else in the clear half |
| Anvil | Read as a rippled texture; stars showed through its body |
| Over time | Only the night's tint changed (the watches) |
| Events | A lock and a level-up could hardly be seen; a back-to-back run's corona not at all; four lines burst like a firework's shell; a twist's ring was twenty pixels wide; three lines, four lines, a perfect clear and a chain's end all read as "violet bolts at the summit" |

### What changed in the picture

| Part | Now |
|---|---|
| The night's key light | Every watch has one (`moon` in `pyrestorm-hours.js`): the afterglow's crimson at dusk, then the moon's, amber as it rises and cool blue-white high up. It rakes the land from the moon's side (`u.rake`), so slopes that turn to it show and the country has a shape where nothing burns |
| The moon | A fat crescent with earthshine on its dark limb and a halo in the ash haze; under the horizon at dusk, it climbs the clear side of the sky through the night (`moonEl`, `moonAz`). Its own light is added to the sky's, so its dark limb is never darker than the sky round it |
| Sky | The Milky Way as a band in its own frame with one rift of dust (`milky` by the watch), a few bright stars among the many, and a dome of lit haze round the summit that swells with the fountain |
| Land | Ribs and gullies down the cone (noise read round the volcano's axis), lumps and hollows on the eye's own slope (a height from the noise, near the eye only), both as a turn of the normal the key light finds |
| Lava | A river wide on screen has a cross-section: an open core running toward yellow between crusted banks, the core's width wandering along the river, slugs of hotter lava riding down it, streaks drawn out along the flow. Threads keep their even look |
| Fountain, fissure | The fountain's body is fire: a jet that widens as it climbs, torn into tongues by noise carried up it, white-yellow in its throat, a ragged red crown. The fissure's curtain is drawn the same way and has four vents, no two alike, rising and sinking out of step |
| Column | The fire's light reaches further up it the taller the fountain stands, a dull red of it carries on under the bend, and the lobes that face the moon take its cool rim |
| Anvil | It streams downwind and turns over (its pouches are a slice of 3D noise that moves with the clock); hot orange near the column sinking to red downwind; whole inside its outline, so no star shows through it |
| The snags | Six charred trees built by script in Blender (`scripts/blender/pyrestorm_snags.py` → `pyrestorm-snag-models.js`), nineteen of them placed in knots on the eye's own slope, left of the card and right of the HUD: black shapes against the rivers' glow with the fire's rim on their far edges, their broken ends still smouldering (`pyrestorm-snags.js`, one mesh, one draw) |

### Varied over time

**The eruption's phases** (`pyrestorm-phases.js`). Beside the watches the mountain keeps a wheel of
its own, a phase every 86 s with a rest at each end, a level-up one phase on (the same eased offset
as the watches', so a level turns the night and the eruption together). Five phases at 86 s against
eight watch steps at 100 s meet in the same pairing only after hours.
([sheet](pyrestorm-captures/living-phases.jpg))

| Phase | The mountain |
|---|---|
| strombolian | As it always was (every number of this phase is 1: the look before this pass) |
| paroxysm | The fountain stands over two thousand metres, the rivers run fast and bright, embers fill the air |
| ash storm | The column goes dense and dark, the anvil thickens, ash falls in veils, and the storm strikes by itself |
| effusive | The column thins to pale gas; the rivers swell over their banks and the fissure's curtain stands tall |
| the glow | A lull: the fountain sinks into the crater, a thin plume of steam stands over it lit by the lava lake's breathing, the anvil breaks into patches and the stars show |

**The mountain's own happenings.** One every 23 s or so, picked by the clock alone (a hash of its
slot, weighted by the phase it falls in, never the same twice running), so a seek replays them: a
lone bomb thrown far out onto the plain, a glowing rockfall down a gully, a shooting star, a gust
of embers off the near rivers, a vent of the fissure jetting, a stroke of the storm, the lava lake
turning over, a pour of fresh lava. They are softer than any gameplay event, are not counted as
play, and never shake the ridge.

### The event language now

([locks, clears, four lines](pyrestorm-captures/living-events-1.jpg),
[twist, back-to-back, perfect, level-up](pyrestorm-captures/living-events-2.jpg),
[chain, game over, happenings](pyrestorm-captures/living-events-3.jpg))

| Event | What is new |
|---|---|
| Lock | As before, a little smaller (a hard drop throws 3.6 to 5.8 bombs a cell, not 5 to 8), so an ordinary burst never rivals the blast |
| Hard drop | Spatter leaps off the near rivers where they pass the ridge, off both for a long fall |
| Three lines | The fissure answers: its vents jet together |
| Four lines | The bombs leave the whole crater's width, steeply, over most of a second, each drawing its parabola in deep orange (an eruption, not a shell); a thermal of glowing ash climbs the column, which swells where it passes; flows of ash pour down the cone hugging its ground; after the discharge the storm strikes the cone's shoulders twice |
| Twist | The vortex ring is 1.7 times the size, and the hot air over the near lava winds up into a whirl of fire on the side the piece turned in on (`pyrestorm-whirl.js`); on both rivers for a twist of two lines |
| Back-to-back | Sulphur catches: wisps of blue fire rise off the near rivers, the fissure and the crater's rim for as long as the run lasts, more with every step of it, with blue tongues along the lava's banks and round the crater's mouth |
| Perfect clear | The whole storm lights at once and the land stands in its light for a breath (`u.stormLight`: one swell, never a strobe); a wave of fire runs down both rivers from their sources to the eye and the lava is gilded behind it |
| Level up | A flank vent tears open on the cone's face in a gap between its own streams: three fans of fire along its head (`pyrestorm-fans.js`) and a fresh stream down the fall line that then cools; the eruption moves a phase on with the night |
| Chain | The column's upper reaches glow with the charge |
| Game over | A last breath of ash, the column thins, the rivers crust over to a dull red, the ash comes down; the next run wakes it with a burst |

Lightning now keeps clear of the board and the HUD (`boltBehindBoard`): a crawler or a stroke is
tried a few times and the first that runs clear of both all its way is taken (above a card by
twelve hundredths of the screen, where the next pieces are shown). A thin bright line behind the
interface read as a crack in it (SKILL #1753).

### An independent critique, and what it changed

After the first build of this pass an agent with no knowledge of the work was given the capture
sheets and asked for a blunt review. Its eight worst points and what was done:

| It said | Done |
|---|---|
| Cloud lightning sits behind the HUD and reads as cracks in the UI | `boltBehindBoard`, above |
| The level-up is invisible | Fans of fire on the vent, a wider stream, vents moved into the gaps between the cone's own streams |
| The lock burst under fast play rivals the four-line blast | Lock bursts trimmed, the blast's fountain raised |
| The event smoke is cartoon discs | A puff thins toward its edge all the way in from its middle (#1754) |
| The perfect clear has no signature (a three-line clear with more bolts) | The storm's light on the whole land; the wave's fountains uneven, never a comb's teeth |
| Four lines read as a firework | Thin arcs of every thickness and length; the column swells with the thermal |
| The fissure is three cloned cones on a ruler-straight bar | Four vents of different place, width and strength, swelling out of step; the line's own glow patchy |
| Back-to-back and the happenings are too faint | Wisps of blue fire; the happenings left soft on purpose |

Also from it: the moon's dark limb was darker than the sky (now additive), stars showed through
the anvil (now whole), the bottom of the frame was an empty grey plain (the slope's relief, the
key light held back near the eye, the snags in knots), breakouts' toes drew as red dashes on the
plain (let go under a pixel), game over kept its rivers bright (they crust over).

### Traps met

- **A firework.** The blast's ring of bombs left one point in one frame at every bearing, each with
  a height drawn apart from its range. Thrown steeply out of the whole crater over most of a second
  it reads as an eruption (SKILL #1749).
- **A rope.** The first fire whirl was two sine helices of one pitch round a solid body. A thin
  core with three broken wisps at different pitches reads as flame (#1750).
- **An invisible vent.** The level-up's stream ran beside a stream that was already there; a zoom
  showed it, the game's frame did not. Features an event adds go in the gaps (#1751).
- **A neon outline.** Blue fire as a smooth band along the banks read as an outline round each
  river. Tongues, and beads on the far threads (#1752).
- **Lozenges on the plain.** The gilding lit the cooled lobes beside the rivers; anything that means
  "lava runs here" is gated by the field's heat (#1610).
- **Trees inside out.** The snags drew pale all over: the export flipped the winding for an axis
  change that is a rotation (#703).
- **A sky of grey cloud.** The Milky Way's noise was read in bearing and elevation; it is a band in
  its own frame now (#1427).
- **Twenty per cent dearer.** The pass first cost a fifth more GPU time on every tier. Two changes
  paid for it without moving a pixel that can be seen: the lava's crust is worked out only under a
  channel (a per-pixel branch whose texture reads take explicit gradients differentiated outside
  it), and the column's proxy tube went back to its width (it had been widened 15 % in area for a
  fatter ash-storm column, and every pixel of the tube is marched) (#1104).

### Verification

- **Unit tests:** ten files, 362 tests (`tests/unit/pyrestorm-*.test.js`), 46 of them new in
  `pyrestorm-living.test.js`: the phase wheel (the first phase is all ones, rests, plain mixes, no
  jump over two hundred seconds of frames), the happenings (the clock's alone, never twice running,
  suited to their phase, uncounted as play, no shake, none replayed by a seek), the moon by the
  watch, each event's own effect, the snags (wound outward, rooted on the land, clear of the card
  and the HUD at three sizes), lightning clear of the board and the HUD, the storm light as one
  swell held back by Reduce flashing. Every material, the new ones included, builds for WGSL and
  GLSL at High and Minimal.
- **Gates:** typecheck, the TS and lint ratchets at their baselines (no lint errors in these
  files), architecture fitness, import boundaries, the theme lifecycle audit, the palette check,
  IP strings, perf budgets, release gates and the production build with its boot closure: all pass.
- **Pictures:** every phase, watch and event on WebGPU, and rest, events, the lowest tier and a
  phone frame on the WebGL2 backend, with clean consoles
  ([backends and tiers](pyrestorm-captures/living-backends-tiers.jpg)). Captured in a private
  headless Chrome on the RTX 5080 Laptop.
- **Real game** (headless Chrome, a private dev server, Single Player, WebGPU High, 1600 × 900,
  real key presses): the theme starts, twenty-five hard drops play with their bursts and spatter,
  the run ends and the menu returns, with no console error.
- **GPU time** (the playground live at 1920 × 1080, uncapped, GPU timestamps, median of three
  rounds interleaved with main): High 1.21 → 1.10 ms, Low 0.76 → 0.80 ms, Minimal 0.67 → 0.69 ms.
  Before the two cost fixes it was 1.45, 0.91 and 0.82.
- **Not measured:** an integrated GPU, a physical phone, the fleet bench, local multiplayer and
  Infinity layouts, and how the phases and happenings feel over an hour of play.

### Open calls (mine to raise, not decisions made)

- The theme's icon and `docs/theme-screenshots` still show the old picture.
- Four lines still end in a rain of arcs: to a still frame it can look like a willow firework.
- The snags are a new thing in the picture; `parts=` can leave them out to compare.
- The glow phase is a deliberate lull; a player who meets it first sees the quietest picture.
- Chromatically the theme is still orange on violet; the blue fire and the storm light are its only
  other colours.

## Fifth pass · 12 December 2026

[Drag between the two views and inspect the solo board](pyrestorm-captures/december-review.html)
or open the [original](pyrestorm-captures/dec-before.jpg) and
[updated frame](pyrestorm-captures/dec-dusk.jpg) side by side. Both are High at 1440 × 810,
ten seconds into the same first watch. The pictures come from the renderer.

### Where the picture fell short

| Area | Observation in the original frames | What changed |
|---|---|---|
| Volcano | At rest the shoulder looked smooth, with few clues to its scale. The fountain burned through to white. | Cut radial ribs and a broken shoulder into the actual height field. Use the same height for impacts. Rebalance the fountain's energy by particle count and let larger clots fall away from the core. |
| Rivers | Orange ribbons had a uniform edge and a wet-looking highlight. Thin branches disappeared into the plain. | Keep the flow map. Vary width, braid the channels, separate stationary banks from moving plates and send heat downstream. Low ledges follow the baked meanders, lit on the face turned to the current. |
| Fissure | Similar fountains rose together, with almost identical shafts of light. | Individual vents breathe at different rates. A travelling wave lifts both the spray and the light below it. The gas drifts away from the source. |
| Fields and foreground | Between the burnt trunks and the first channel there were few clues to depth. The dark land vanished into the haze. | Retain the modelled snags. Add broken, bevelled basalt, exposed facets, cooling seams and the reflected colours of moon and lava. |
| Plume and sky | The ash at the mouth lost definition in bloom. The high clouds felt separate from the eruption. Large square stars competed with sparks. | Light the folds from below, let the ash hold a cool shadow, add drifting low clouds along the horizon, soften the stars and expose more of the crescent. Reserve the coldest highlights for lightning. |
| Motion and colour | The slow changes of night and eruption were useful. Between them there was too little change in the relative strength of the two vents. | Keep the five night palettes and five phases. Add changing wind, cloud cover and fountain pressure on shorter independent cycles. Sample gusts when clots leave the vent. Give ash and embers separate travel and cooling. |
| Lightning | A second line added another similar strike. Some leaders started abruptly in the sky. | Vary the branches, taper the source into the clouds and use the far vent when the whole path can clear the HUD. Impacts briefly light the land. |
| UI | The general purple chrome looked unrelated to the landscape. In a tall live game the queue and top controls hid the summit. | In the normal solo well use a copper rim, dark plum glass and a pale gold score. Retain the seven piece colours and danger cues. Frame the crater beside the live queue in portrait and ease back when the board closes. |

The cut into the breach mattered. Roughening the cone alone made its main stream pool too early.
The floor has gentler erosion than the walls. Tests now check every step of all nine summit
streams and that the breach feeds the first 500 metres of the main river.

### What the player sees

| Trigger | Response |
|---|---|
| Lock | A short, piece-tinted burst leans toward the column where the piece landed. Cooling fragments stay on the slope. |
| Hard drop | The ridge takes the impact, the crust separates and the near river throws up spatter. Long falls reach both rivers. |
| One line | A row-aimed stroke. High rows hit the cone and lower rows reach the plain. |
| [Two lines](theme-screenshots/pyrestorm.png) | The second stroke crosses to the fissure. When it cannot clear the screen edge, board or score, it uses the visible slope. |
| [Three lines](pyrestorm-captures/dec-triple.jpg) | The strokes walk across the mountain while a pressure crest travels along the fissure. A quick repeat strengthens the crest. |
| [Four lines](pyrestorm-captures/dec-solo-quad.jpg) | A blast opens the crater. Trails of different lengths fall back through a climbing thermal. Glowing material rushes down the gullies and lightning answers on the shoulders. |
| Cascade | Successive waves build a gust and send stronger impacts higher up the mountain. |
| [Twist](pyrestorm-captures/dec-twist.jpg) | A tilted ash ring rises from the mouth. The near fire whirl follows the piece's side. A two-line twist winds up both rivers. |
| Combo | Crawling lightning, increasing charge in the ash and a higher fountain follow the chain. |
| [Chain break](pyrestorm-captures/dec-chain.jpg) | A long chain releases a blue-white discharge into the summit with a brief flare. |
| Back-to-back | Blue tongues and wisps strengthen on the rim, fissure and banks. The next difficult clear brings a summit strike. |
| [Perfect clear](pyrestorm-captures/dec-perfect.jpg) | A broad swell of sheet lightning, branches across the valley, a crown of strikes and a wave of gold down the channels. |
| Level up | The night and eruptive phase advance. A flank vent breaks open and feeds a new cooling stream. |
| [Game over](pyrestorm-captures/dec-over.jpg) and restart | A final puff, falling ash and dull red channels. The next run wakes the mountain with a burst. |

The watch changes on a 100-second step and the eruption on an 86-second step. Between them
the existing ambient events can produce a single bomb, a rockfall, a meteor, a gust of embers,
a jet, an isolated strike, an overturning lava lake or a new pour. No event needs a new gameplay
subscription. The effects share the existing particle pools and flash limits. Reduced motion
holds the view steady, removes heat shimmer, slows the clouds and damps the pressure crest.

### Rendering and checks

- The foreground and river ledges share one static mesh and one material. Building them in
  groups lets the existing loading budget yield between groups. The lower tiers omit small
  fragments while keeping the main formations. The terrain and rocks are procedural so they
  fit the same seeded channels and heights. The existing tree assets stay in place.
- The [theme icon](../src/themes/pyrestorm/pyrestorm-theme-icon.png) is a direct square
  capture through the icon lens. Its AVIF, runtime manifest and Odyssey colour row were rebaked.
- The [solo board](pyrestorm-captures/dec-solo-perfect.jpg) was populated by hard drops.
  Four-line and perfect-clear effects were triggered directly on the live theme to compare
  the same stack. The [portrait check](pyrestorm-captures/dec-tall.jpg) used a desktop browser
  with a 430 × 860 viewport.
- Reproduce in the playground with `?effect=pyrestorm&maxFps=30&t=10`. Add
  `&event=clear&lines=3&eventAge=.8` or `&watch=3&phase=1&event=perfect&eventAge=.8`.
  Use `&watch=3&combo=7&b2b=3&event=release&eventAge=.28` for the chain break.
  Remove `t` and use `&demo=1` for live play.
- Verified the final dusk and perfect-clear frames in an isolated Chrome DevTools session on
  WebGPU. Both consoles were clean. Also checked WebGL2, Minimal and Low, an ultrawide view,
  reduced motion and a live High demo capped at 30 fps. The desktop uses an NVIDIA Blackwell GPU.
  The playground registry was limited to Pyrestorm for the final captures because an unrelated
  study had a broken import. No changes were made to that study or to the shared registry.
- All 669 tests across 17 selected suites passed, including shader checks, theme lifecycle,
  the icon encodings and the Odyssey palette. Type checking, dependency boundaries, theme
  lifecycle and the palette audit passed. Theme ESLint reported only line-length warnings.
- This is a visual and functional check. The machine was shared. No comparative GPU budget or
  uncapped frame rate is claimed. Integrated graphics, a physical phone, local multiplayer and
  an hour-long run remain untested in this pass.
