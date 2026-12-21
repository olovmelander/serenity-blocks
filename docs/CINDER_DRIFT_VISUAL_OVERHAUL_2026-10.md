# Cinder Drift — the drifting crust

Implemented 2026-10-08 on `feature/cinder-drift-masterpiece`, with Three.js 0.186.1. A
from-scratch rebuild: it replaces the earlier theme in full (a classic `WebGLRenderer` scene of
one full-screen magma shader, point-sprite embers and smoke, and its GLSL shader module). Cinder
Drift keeps its identity — underground, magma and black rock, smoke and cinders, a strict heat
palette — and everything else is new. This document records the shipped design and what was
verified. It is a reference, not a backlog.

[Latest audit, screenshots and measurements](#december-2026-visual-audit)

## The picture

The November 2026 pass revisits this composition and the event choreography. The [current audit and captures](#november-2026-chamber-and-gameplay-audit) appear below.

A magma chamber deep underground. The viewer stands on a ledge a little above a lake of lava.
Cliffs of columnar basalt close the chamber on both sides and meet in a throat at its far end;
broken columns step down from their feet into the lake, islands of columns stand in the lava,
and more hang from the roof like organ pipes. The great fall pours out of a mouth in the left
cliff. On the right one cold shaft of night comes in through a hole in the roof. Between them
the lake lies under a crust of dark plates, and the crust drifts: from the fall, past the
viewer, away to the right.

![The chamber at rest](cinder-drift-captures/desktop-rest.webp)

The gameplay card covers the middle of the frame, so the picture is built for what stays
visible: the fall to the left of it, the lit island and the nearer stack to the right, the lake
below, the roof above.

![In game](cinder-drift-captures/desktop-ingame.webp)

## The one idea

The crust is always trying to close, and the board keeps breaking it open. One number decides
how the lake looks at any point — its heat. Cold, the seams between the plates are hairlines.
Warmer, they open and the plates shrink to rafts. Hot, the lake stands open. Everything the
board does is heat put into the lake, and the lake remembers it.

## Event language

| Event | Response |
| --- | --- |
| Piece lock | The piece's heat drops into the lake beside the card — further out the further the piece lies from the middle of the board, further away the higher it lies. A burst of light, a short jet of lava and a crown of drops leap where it strikes; a ring runs out through the crust and the plates part as it passes; the rock near it is lit for an instant; sparks in the piece's colour spray from the card's edge at the piece's own height. The pool it melted **stays**: it drifts away with the plates and takes about a quarter of a minute to skin over, so a run of play leaves a trail of cooling pools across the lake. |
| Hard drop | The same, harder: a taller jet, a wider ring, twice the drops, and the chamber shakes. |
| Line clear | Each cleared row vents sideways out of the card: a tongue of fire and a spray of sparks from both edges at the row's height. A wave runs out through the lake and up the cliffs, one front per line; the seams blaze as it passes. A fissure opens across the lake behind the board: two fountains for one line, four for two, six for three, standing out of a hem of flame that lights the rock around it. |
| Combo | The chamber's pressure rises. The crust thins and drifts faster; lava climbs in the seams between the columns; the fall swells; the cinders storm upward; drops of lava begin to fall from the organ pipes, and under a long chain it rains fire. Every step of the chain past the first cracks another fissure in the cliffs (up to six) that pours a stream into the lake, and veins of light spread through the columns round it. When the chain breaks the chamber lets its breath go and the fissures cool. |
| Four lines / perfect clear | The chamber holds its breath: every light sinks for a quarter of a second. Then the whole fissure stands up as a curtain of fire — twelve fountains out of a wall of flame — a shock runs out through the rock, bombs of lava arc across the chamber on tails of embers and melt the crust where they land, and the lake stands open. |
| T-spin | The crust turns round the foot of the board: a whirl that winds up and lets go. |
| Level up | The chamber burns a different fire: five palettes, cycled (ember, crimson, gold, forge, rose). |

Combo here is the true consecutive-clear combo (one `ComboTracker` per player in
`CinderDriftDirector`); the bus's `COMBO` event is cascade depth (ADR-0011). With several boards
on screen each lock strikes beside its own board, and the chamber takes the longest chain any
board is holding.

![Lock, clear, combo and four lines](cinder-drift-captures/desktop-events.webp)

## How it is built

| File | Role |
| --- | --- |
| `cinder-drift-core.js` | Three-free constants and maths shared by the plan, the choreography and the shaders: ring and wave timings, how long the lake holds heat, the five palettes, how the camera turns for an aspect. |
| `cinder-drift-layout.js` | The chamber's plan, seeded and deterministic: a height function for the rock and the columns cut from it, with what the light needs per column; the fall and its mouth, the fissure streams, the fountain line, the shore-distance grid. |
| `cinder-drift-heat.js` | Three-free: the lake's memory of heat, a wrapping field in plate space that cools in closed form. |
| `cinder-drift-tsl.js` | Hashes, the baked noise and plate textures, the shared uniforms, the chamber's light (the heat-to-colour ramp, lock rings, clear waves, the curtain's light, the haze every surface fades into). |
| `cinder-drift-lake.js` | The lake: plates, seams, open lava and its skin, the crust's shading. |
| `cinder-drift-rock.js` | The columns (one instanced prism) and the shell behind them. |
| `cinder-drift-falls.js` | Running lava as one instanced ribbon — the great fall, the fissure streams, the fountains, the lock jets — and the fissure's wall of fire. |
| `cinder-drift-air.js` | Embers, smoke, the great fall's plume, the night's shaft. |
| `cinder-drift-fx.js` | Spatter (drops and sparks), bombs, flashes, row jets. |
| `cinder-drift-world.js` | Owns the uniforms, the parts, the camera rig and the choreography. Shared with the playground effect, so what is iterated there ships. |
| `cinder-drift-director.js` | Renderer-free: stages bus events per player and resolves one lock and one clear per frame. |
| `cinder-drift-composition.js` | Three-free: reads the live card, board and HUD rects and maps board columns and rows onto the screen. |
| `cinder-drift-post.js` | One scene pass, bloom, and one output pass. |
| `cinder-drift-quality.js` | The six tiers. |
| `cinder-drift-theme.js` | Lifecycle, renderer selection, settings, layout watch, GPU-loss recovery, capture flags. |

Techniques worth knowing before changing it:

- **One node renderer on both backends.** `WebGPURenderer` on WebGPU, its WebGL2 backend
  otherwise (or `?forceWebGL`). There is no `ShaderMaterial` and no classic `WebGLRenderer`
  left. Nothing uses compute and nothing is downloaded.
- **Nothing is lit by a light.** Every material shades itself (`MeshBasicNodeMaterial`) from
  shared uniforms: the lake's glow from below, the great fall as a point of light, the night
  through the roof, the board's pulses, and one haze function every surface fades into.
- **The crust is a baked Voronoi with true edge distances** (512², half float, CPU-built mips;
  13 × 13 jittered sites, tileable). The lake reads it in *plate space* — world position minus
  how far the crust has drifted — so the plates ride past as rigid rafts. The seam's half-width
  is a function of heat, compared against the stored distance to the nearest plate edge. A second
  read of the same texture at a finer scale gives the hairline cracks inside a plate and the
  small dark plates that open lava skins over with.
- **Energy survives distance.** Far away the plates are smaller than a pixel and the mip chain
  averages the seams away, so the lake fades from the drawn seams to the *fraction of it that
  stands open at that heat* (the area of a plate within a given distance of its edge). The far
  lake keeps its glow without aliasing.
- **The lake remembers.** `HeatField` is a 192² wrapping field over a 256 m square of plate
  space (longer than the chamber, so a pool's wrapped twin lies beyond the far wall) holding the
  heat as it stood at one reference moment; the shader and its CPU twin both cool it from there as
  `heat · e^(−(t − ref)/hold)`. Writing a pool re-bases the whole field to the present first, so
  the texture is uploaded only when gameplay happens, any number of pools can be alight at once,
  and they drift with the crust for free.
- **A column knows what hides it.** The plan marches from every column toward the open lake and
  toward the fall and stores the height below which its neighbours block that light. The shader
  turns those two numbers into the stepped shadows between rows of columns. A third number is
  how closed-in its cap is, a fourth which way the open lake lies.
- **One prism, one interleaved buffer.** Every column is an instance of a six-sided prism rooted
  under the lake or in the roof; twelve floats per column travel in one
  `InstancedInterleavedBuffer` (WebGPU binds at most eight vertex buffers). Faces roll away
  toward their edges in the shader, so a column reads as worn stone, not a box.
- **The seams between columns are the chamber's veins.** The same edge distance that darkens the
  gap between two columns is where light appears: lava rising with the pressure, and veins
  spreading from each open fissure.
- **Running lava is one ribbon.** The fall, the six fissure streams, the twelve fountains and the
  four lock jets are instances of one strip that follows a ballistic curve (accelerating away
  from a lip, decelerating to a fountain's crown), turns about the vertical to face the camera
  and stretches its texture by the time the lava has been falling.
- **Closed form first.** Embers, drops, sparks, bombs, flashes, rings, waves, fountains and row
  jets are functions of the world clock and event timestamps. Nothing is created at event time:
  events write numbers into ring-buffered uniform slots and preallocated pools, and a pool that
  must be melted later (a bomb landing) waits in a short queue. `seek(t)` plus a fixed-step
  replay reproduces any frame.
- **HDR, single output.** The scene is scene-linear; a max-channel knee selects what blooms (no
  MRT), and one output pass does the heat haze (one blurred noise fetch bends the scene lookup;
  no extra scene taps), the lens fringe, the calm zones on the card and HUD, bloom, shafts
  dragged out of the great fall, a hue-preserving filmic curve, grade, vignette, grain and
  dither. An iris closes as the chamber flares so its colours survive a four-line clear.
  `usesMrtScenePass()` is false.
- **No MaterialX noise.** One tileable fBm texture is baked on the CPU with its own mip chain.

## Tiers

| Tier | Columns | Embers | Smoke banks | Fall plume | Drop pool | Drops per fountain | Bombs | Lake detail | Bloom, shafts | Heat haze | Scene MSAA |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| Minimal | 1,668 | none | none | none | 384 | 28 | 5 | plates | off | off | off |
| Low | 2,424 | 420 | 10 | 8 | 1,024 | 70 | 7 | plates, the fall's glint | off | on | off |
| Medium | 3,331 | 900 | 18 | 12 | 2,304 | 160 | 10 | full | on | on | off |
| High | 4,577 | 1,600 | 26 | 16 | 4,096 | 300 | 14 | full | on | on | 4× |
| Ultra | 5,626 | 2,400 | 32 | 18 | 6,144 | 460 | 14 | full | on | on | 4× |
| Extreme | 7,047 | 3,400 | 40 | 22 | 8,192 | 620 | 14 | full | on | on | 4× |

A lower tier does not drop columns out of the same plan (that would open holes in the cliffs):
the plan is cut coarser, with wider columns. "Full" lake detail adds the hairline cracks inside
the plates, the skin on open lava and the ragged edges of the rafts (two more texture reads).
Minimal draws no smoke and no shaft of night in the air (the cold light still falls on the rock).
Minimal and Low render at a reduced pixel ratio (0.7 and 0.85).

Every tier keeps the whole picture and every event. These are allocation budgets, not
measurements of frame rate.

## Assets

None. The plan, the columns, the plates, the noise and every effect are generated in code, and
nothing is downloaded. Blender was offered for this pass and was not needed: every shape in the
chamber is a prism, a sheet or a quad, and what makes them read is the plan's light data and
the shading.

## Verification

- Unit tests: 149 new tests in four files (director 21; plan, heat field, core maths and
  composition 42; world 42; theme 44), all passing. The Cinder Drift case left
  `mobile-classic-theme-quality.test.js` (the theme no longer builds a classic
  `WebGLRenderer`), and the Settings URL-parameter reference gained the theme's five capture
  flags (its two catalogue test files pass).
- Whole suite, run once while other sessions kept the machine busy: 689 files, 9,176 tests;
  683 files passed. Five of the six that did not are 5 s and 10 s wall-clock timeouts in files
  this change does not touch (the URL catalogue's source scan, Stellar Drift, the Odyssey world
  bake and forest lever, Earth core); all five pass when run on their own with a long timeout.
  The sixth, `odyssey-level-briefing.test.js`, expects a comma as the thousands separator and
  gets this machine's Swedish-locale space; it fails identically on untouched `main`.
- Gates: typecheck; lint ratchet (804 errors against a baseline of 807: removing the old theme
  took three with it, the new files add none; the baseline was left as it is); theme lifecycle
  audit; dependency boundaries (1,284 modules); production build with the boot-closure guard
  (the theme's chunk is about 89 kB, 34 kB gzipped); IP-string gate; Pages artifact check;
  release gates — all pass. The palette gate fails on `main` and here for the same unrelated
  reason (Stillwater); Cinder Drift scores 3/7 on it, as before (its piece colours are
  unchanged).
- Playground captures on WebGPU (RTX 3070 Laptop), on the final code: rest with and without
  the board; a hard drop; a two-line clear; a held chain of six; four lines 1.6 s and 3.9 s
  after the clear (the curtain, then the bombs in flight) and 0.65 s into a chain of five;
  Minimal, Medium and Extreme; High and Low on the forced WebGL2 backend; an upright 430 × 852
  frame at rest, through a hard drop and through a four-line clear. Sixteen frames, no console
  errors or warnings. Earlier in the pass, on code that differs from the final only in tuning:
  one- and three-line clears, the hush, a T-spin, a perfect clear, chains of three and eight,
  the other four palettes, reduced motion.
- In the real game (Electron, dev server, single player; `unlockAll=1`, because the theme is a
  collection reward and a fresh profile does not own it): the theme starts on WebGPU, aims its
  events at the live board, takes a bus-injected hard drop, locks, clears, a chain and four
  lines, survives a live quality change (High to Medium) and lets go of its canvas when another
  theme takes over. The same event script ran clean on the WebGL2 backend at Low. Both runs
  were repeated on the final code: no console errors or warnings in either.
  `scripts/validate-all-themes.mjs --theme cinder-drift` was queued behind other sessions' GPU
  jobs and timed out after fifteen minutes without getting a turn: it has not been run.
- A second agent wrote the tests and reviewed the CPU-side code. What it found, all fixed and
  covered: a four-line clear spent the ring, flash and drop pools that a lock in the same frame
  was using (bomb landings now take theirs when they land, a curtain's drops are budgeted per
  tier, flashes have twice the slots); bombs could come down inside rock; a lock took the
  upright placement on any window whose card ended above 90% of its height, which includes
  1080p; the heat memory tiled inside the chamber (a pool had a twin 128 m up the lake); the
  arch over the fall's mouth was inverted where the roof was lower than the arch; two fountains
  and three stream feet stood in rock; an upright phone taller than the capture lost the fall
  off the left edge; events were stamped with the previous frame's clock; a palette snap was one
  ulp off, so a replay was not bit-exact.

Observed, not measured (the page's animation-frame cadence over the event script at
1584 × 813, while other sessions were using the CPU and the GPU): a mean of 7.7 to 7.9 ms
(about 128 fps) at High on the RTX 3070, 99th percentile 9 to 15 ms, no frame over 66 ms; the
same on the WebGL2 backend at Low.

Not verified: GPU cost per tier through the theme perf lane (ADR-0016); the integrated GPU;
physical phones; local multiplayer and Infinity layouts in a capture (their routing is
unit-tested only); a window larger than 1584 × 813, which is the largest this laptop's screen
allows (so the 1080p lock placement is fixed by reasoning and a unit test, not by a capture);
the icon on an Odyssey level orb; sessions of several hours. The scene was judged from stills
and seeked sequences: nobody has yet watched it run in real time, so the speeds (the crust's
drift, the flicker of the fall, how long a pool takes to skin over) are set by calculation.
`docs/theme-screenshots/cinder-drift.png` still shows the previous artwork (a fleet capture
writes it).

## Atmosphere pass (2026-10-20)

A second pass on the look, on branch `feature/cinder-drift-overhaul`. The chamber read as one
flat orange-brown veil: every surface faded into a haze that was nearly as bright under the roof
as over the lava, the lake lit the rock almost as much forty metres up as at its foot, and the
fall's light reached across the whole chamber. The basalt read as soft blocks, the crust as flat
paint, and the fountains of a four-line clear as a row of equal sawtoothed cones.

| Before | After |
| --- | --- |
| ![before, at rest](cinder-drift-captures/atmosphere-before-rest.jpg) | ![after, at rest](cinder-drift-captures/atmosphere-after-rest.jpg) |
| ![before, four lines](cinder-drift-captures/atmosphere-before-quad.jpg) | ![after, four lines](cinder-drift-captures/atmosphere-after-quad.jpg) |

What changed:

- **Light where it comes from.** The lake's light on the rock falls off steeply with height and
  shifts from orange at the waterline to deep red higher up; the fall's light is close to an
  inverse square, so it lights its own corner. The haze is dark smoke overhead and glows only low
  over the lava; bloom spreads less.
- **A fume over the lava** (`cdFume` in `-tsl.js`, applied by `cdAtmosphere` to every surface).
  Its density falls off with height (`FUME_SCALE` 2.4 m) and is integrated along each view ray in
  closed form, so a look across the lake passes through metres of glowing fume and a look at the
  roof through almost none. It drifts in banks with the crust. The far lake and the feet of the
  far columns sink into it, which gives the chamber its depth.
- **Basalt, not blocks.** Flat faces with sharp arrises (the face roll is a third of what it
  was), a narrow dark seam between columns with a chipped bright edge beside it, and close up a
  fine grain and the pits gas bubbles leave. A face that looks down mirrors the lava's glow
  (glassy basalt).
- **The crust has relief.** Each raft is domed over its heart with its rim rolled down into the
  seam (a gradient of the plate texture's edge distance, two more fetches on Medium and up), with
  ropy wrinkles; ash on a raft's crown, black glass at its rim (only the glass mirrors the fall).
  A wide seam runs white down its middle.
- **The great fall** carries rafts of darker crust down its white body, and where it strikes the
  lake a **plume** of steam and smoke rolls up out of the splash, lit hot from below (a new part,
  `plume`: 8 to 22 puffs by tier, none on Minimal, one draw).
- **The shaft of night** is brighter, hides less of the fire-lit smoke behind it, and has motes
  of ash turning in it.
- **Fountains.** A four-line clear's curtain stands at very different heights (a few far taller
  than their neighbours), and a fountain is a smooth white column that tears into clots toward its
  crown. The sawtooth on every tapering lava ribbon is gone: each segment of a ribbon is a
  trapezoid, and `uv.x` interpolated over its two triangles kinked along the diagonal once per
  segment; the shader now divides the interpolated offset across by the interpolated width, which
  is exact (the same fix applies to the fall and the streams).

![the cliff close up](cinder-drift-captures/atmosphere-cliff-closeup.jpg)
![the great fall and its plume](cinder-drift-captures/atmosphere-fall-closeup.jpg)

Verified with single-effect playground captures (1584 × 787, WebGPU, private dev server): rest
with and without the board, a hard drop, a two-line clear, a held chain of six, a four-line clear
1.6 s in, the cliff and the fall close up with the new inspection lens (`eye=`, `aim=`, `fov=`),
High on the WebGL2 backend through a four-line clear, Low on WebGL2, Minimal, and an upright
430 × 932 frame. No console errors or warnings. Unit tests: the five Cinder Drift files and the
URL catalogue (162 tests) pass; the tier tests now cover the plume.

Cost (playground, High, 1980 × 985, GPU timestamps, NVIDIA Blackwell): GPU p50 0.58 ms, p95
0.63 ms, against 0.46 / 0.49 ms for the same build without this pass; CPU p50 0.9 ms; no dropped
frames. The fume's two noise fetches in every surface and the crust's relief are most of it.

| | |
| --- | --- |
| ![in game](cinder-drift-captures/atmosphere-ingame.jpg) | ![WebGL2, four lines](cinder-drift-captures/atmosphere-webgl2-quad.jpg) |
| ![Minimal](cinder-drift-captures/atmosphere-minimal.jpg) | |

## Reproduce

Run `npm run dev:playground`, then:

`/playground.html?effect=cinder-drift&t=20&quality=High&board=1`

Add `event=lock|drop|clear|quad|twist|mini|cascade|b2b|perfect|crown|levelUp|gameOver` with `eventAge=<s>`, and `combo=<n>`,
`level=<n>`, `lines=<n>`, `u=<0..1>`, `row=<r>`, `color=<hex>`; `eye=x,y,z&aim=x,y,z&fov=<deg>`
looks from anywhere (the cliff close up: `eye=6,3.5,-6&aim=22,5,-22&fov=55`). `locks=<n>` plays n locks first,
so their pools are drifting in the lake when the event fires. `demo=1` (without `t`) plays a
looping script. `parts=` draws only the named parts; `falseColor=1` bands the pre-tone-map
peak; `noPost=1` shows the raw scene; `forceWebGL=1` uses the WebGL2 backend; `reduce=1` is
reduced motion. In the game: `?cinderDriftTime=`, `?cinderDriftFixedDt=`, `?cinderDriftParts=`,
`?cinderDriftFalseColor=1`.

The October theme icon was a frame of the scene through the playground's icon lens, at rest with two
pools cooling in the lake (the fall over the cracked crust, which is also what the previous icon
showed):

`/playground.html?effect=cinder-drift&t=20&quality=Extreme&icon=1&iconFov=50&iconYaw=0.4&iconPitch=-0.14&locks=2`

captured in an 840 × 840 window, cropped to 77% of the frame around a point 3% below its
centre, given a colour lift (brightness 1.1, contrast 1.18, saturation 1.2) and baked as a
512 px circle on a transparent ground. The capture was taken before the last small
changes to how open lava is coloured, so a new capture of that URL differs a little in the
pools: the icon is reproducible to the eye, not to the byte.

## Captured previews

![Portrait: at rest and a four-line clear](cinder-drift-captures/portrait.webp)

![Tiers and the WebGL2 backend](cinder-drift-captures/tiers.webp)

## November 2026 chamber and gameplay audit

The baseline and revised frame below use the same seed, High quality, 1200 × 720 and a clock fixed at 20 seconds.

![Cinder Drift before and after the November changes](cinder-drift-captures/november-comparison.webp)

The final lighting pass darkened the ash on the cooled plates and reduced the light reflected onto the basalt. The fall and molten seams stand out against the darker stone. [Compare the two lighting passes at the same instant](cinder-drift-captures/november-darker-basalt.webp).

| Surface | Finding in the baseline | Change in the game |
| --- | --- | --- |
| Lake and seams | Evenly lit interior lines made the foreground read like outlined tiles. The plates lost most of their relief away from the fall. | Broken folds run across the cooled skin. Ragged rims, small dark slag pockets, exposed lava and glints from the cold opening distinguish the edges. Lock pools and waves still travel with the crust. |
| Fall, smoke and embers | The fall read as a single bright strip. Its plume disappeared at board scale and most airborne particles shared a round silhouette. | The stream separates into a rope and thin strands. Smoke boils gold at the impact, rolls upward to the lip and leans into the draft as it cools. Sparks stretch in flight and larger cinders turn edge-on. Gas spurts follow the same moving fracture field the lake draws. |
| Cliffs and overhang | Identical terminal faces and little reflected light flattened near and distant rock into one brown mass. | Chipped joints and rust patches catch light from the lake and sky. Two Blender-authored shore fans break the vertical rhythm with tilted columns and fallen drums. Both copies share one mesh and draw. |
| Sky, illumination and haze | A blue shaft suggested daylight behind a solid roof. Shimmer extended across the nearest crust and stray glare softened the stone. | Two openings cut through the mesh. The desktop opening frames cloud, ridges and a moon above the score panel. The smaller opening is visible in portrait. Heat distortion concentrates over the distant shore and fall, with glare limited to the fall's vicinity. |
| Variation and play space | The five fires already made useful long-term palette changes. Airflow, the width of the fall and recurring spark bursts varied much less between those changes. The darkest pieces and two pairs of similar hues were difficult to distinguish. | A changing draft moves embers, roof smoke and the plume at different speeds. Lava delivery swells and eases independently of the level and combo. Olivine, rose iron and tempered steel separate the pieces. A brass rim and charcoal score panel carry the scene's palette into the solo HUD. |

These four frames hold the same camera and level. The cracks travel across the foreground while the plume, shafts and fire colours change over seven minutes.

![The ember, crimson, gold and rose phases at the same level](cinder-drift-captures/november-fires.webp)

The solo capture uses the running game and real hard drops. The event gallery uses the game's solo well markup and styles with a fixed stack for comparison.

![Cinder Drift during solo play](cinder-drift-captures/november-solo.webp)

A lock leaves a small splash tinted by the piece. Hard drops draw a descending trail whose length follows the actual drop distance. A single clear spits lava low along both banks, a double crosses the throws, and a triple climbs in three steps. Four lines bring the chamber briefly to a hush before a curtain of fountains breaks across the lake. A no-line twist coils beside the well. A twist clear feeds a larger eddy and sends fire out of the cleared rows.

Long combos open additional cliff streams. Later cascade waves make two curved fronts meet on the exposed lake. A back-to-back sends a bright line up the basalt joints and leaves a vermilion afterglow. Perfect clears throw golden fans and forked lightning over the banks. When the game announces a perfect clear after the last cascade, the lightning arrives over the eruption already in progress. Level changes shift the chamber toward the next of its five fire palettes. The lake and fall briefly cool at the end of a Solo or Infinity run and at final online standings. Local versus plays its own victory ceremony.

![Cinder Drift gameplay reactions](cinder-drift-captures/november-events.webp)

The [36-second effects demo](cinder-drift-captures/november-demo.webm) shows the timing of locks, escalating clears, a back-to-back and a perfect clear in the playground.

In the running game, two keyboard hard drops registered as two locks. A four-line clear replayed through the game's event bus, followed 330 ms later by a perfect clear, produced one four-line eruption and one crown. [See the replay with the live solo board](cinder-drift-captures/november-perfect.webp).

The selection icon uses the Extreme playground at `t=18&icon=1&iconFov=50&iconYaw=0.4&iconPitch=-0.14&locks=2`, captured at 840 × 840. The 714 px square crop starts at (80, 57) and is masked to the 512 px circle. The source for the shore mesh is [the Blender model script](../scripts/blender/cinder_drift_basalt.py).

### Rendering and frame timing

The isolated captures covered WebGPU, WebGL2, Minimal quality, reduced motion, reduced flashing and a 390 × 844 portrait well. They produced no console warnings or validation errors. The live game reported Chromium's Windows adapter-preference warning. The 331 Cinder Drift and shared regression tests passed, including High and Minimal shader generation for both backends.

On NVIDIA Blackwell at 1200 × 720, a production playground run played about 49 seconds of locks, clears, combo buildup, back-to-back and a perfect clear with a 60 fps cap. Across its three sampling windows the median frame interval was 16.7 ms, the 95th percentile was 17.6–17.8 ms, and sampled GPU time at the 95th percentile was 0.59–0.66 ms. This measures the animated background on one desktop GPU. Physical mobile hardware was not profiled.

Four separate fixed-frame samples at a 30 fps cap had median GPU times of 0.33–0.46 ms at rest and during a perfect clear over a seven-clear combo. One idle sample had a 40 ms GPU spike and a 62.6 ms 95th-percentile frame interval. The other three had a 37.5 ms 95th-percentile interval. High submitted 28 draws in both scenes. Minimal submitted 12 for the reduced-motion perfect clear.

## December 2026 visual audit

The original composition already had a strong left-to-right balance. The lava fall anchors one side and the roof opening draws the eye across the lake. I kept the drifting heat map, the five fire palettes, the pressure built by repeated clears and the way each effect finds space around the board. The comparison uses the same camera, High quality and 12 seconds on the playground clock.

![Previous chamber above the new chamber](cinder-drift-captures/december-chamber.webp)

| Area | What was getting lost | What changed |
| --- | --- | --- |
| Crust and fissures | Plates had similar, nearly level rims and a broad glow that obscured their depth. | Shallow parallax, chipped hot faces and dark lips break up the seams. A second broken reflection catches the moon. A slow thermal pulse moves through the skin. Minimal and Low reuse a noise sample for rough edges and relief. |
| Fall and air | From the board the lava looked like a single luminous strip. Steam blended into the back wall. | The sheet splits into ropes, folds and fine strands with crust riding through them. Steam catches hot light at impact and blue light as it rises. Gusts turn cinders edge-on and carry cool ash through the shaft. Vents spit short, windblown arcs from active cracks. |
| Rock and overhang | The cliff, roof and background shared a brown cast. Repeated column ends made the shore look regular. | Blue rims face the opening. The roof stays in shadow except for chipped edges catching the lake. The [Blender source](../scripts/blender/cinder_drift_basalt.py) builds broken columns, fallen drums and loose wedges. Two or four sites share the same mesh in one draw. |
| Opening and light | A small moon disappeared into grey cloud and the narrow framing lost the focal point. | A cratered disc waxes and wanes behind passing clouds. Stars, a shifting aurora and fine shafts of blue light have independent rhythms. Portrait uses the nearer opening. Two scales of heat shimmer break up distant silhouettes. |
| Play space | Glare spread across the hottest pools. Some of the lower-contrast pieces and previews blended together. | Reflections and the brightest bursts stay around the exposed banks. The solo well uses a dark indigo backing, copper edges and blue highlights on the queue and ledger. Seven brighter piece colours share the same bevel in the well and palette in the queue. |

The lunar cycle lasts about 131 seconds at normal speed. The draft, visibility, aurora, heat and fall vary on different clocks, even at a constant level. The level palette and the pressure of play still affect the whole chamber.

![Live solo board after five hard drops](cinder-drift-captures/december-play.webp)

### Reading events

The old double and triple were too close to the same vertical burst. The largest events relied on brightness, which washed out the ground. The new throws change direction, spacing, height and timing. The gallery holds the same board in place. Read across each row.

![Fifteen event captures with the solo well](cinder-drift-captures/december-events.webp)

| First | Second | Third |
| --- | --- | --- |
| Lock leaves a small pool in the piece colour. | Hard drop streaks down, then sprays outward with the drop distance. | Single kicks low over the lake. |
| Double crosses two streams. | Triple steps up in three throws. | Four lines hush the chamber before the fountains and falling bombs. |
| A no-line spin winds a short amber coil. | A twist clear opens a wider two-armed spiral with a cool edge. | A cascade lights secondary vents between the two wave fronts. |
| Back-to-back sends a bright tip up the basalt and leaves ruby-red joints. | A perfect clear catches the crest in silver and throws a gold canopy under forked lightning. | A delayed perfect crowns the existing volley without restarting the hush. |
| Level-up raises cool light on the rock and two blue sprays a beat apart. | Results cool the lava and let the moonlight through. | A growing combo opens successive cliff streams with a new spray from each. |

### Checks and limits

The live solo check used five keyboard hard drops followed by a four-line event and a perfect-clear callback 360 ms later through the game event harness. The world counted five locks, one quad, twelve fountains, fourteen bombs and one crown. The toolbar in this view prompted a final adjustment to keep the moon visible above the ledger. The event gallery predates that small change in moon position.

![Delayed perfect clear in the running solo game](cinder-drift-captures/december-perfect.webp)

The visual check covered all six WebGPU quality tiers, High WebGL2 at rest and at the peak of a perfect clear, reduced motion and layouts from 390 × 844 to 1680 × 720. Two page loads ran out of browser resources during the final batch. Both passed in a fresh session. The live game logged Chromium's Windows adapter preference warning. There were no shader validation errors. The 599 tests across 15 files include icon and passage palette validation, shader generation, pool wraparound and reset, motion and flash reduction, timing, layout and lifecycle checks.

The trail pool uses 40 to 256 slots and one additional draw. In these captures High went from 28 to 29 draws, including the perfect clear. Minimal went from 12 to 13. Two 40.5-second playground runs on NVIDIA Blackwell with High quality, a 1280 × 720 board overlay, a 60 fps cap and the event demo yielded a 17.3 ms median frame interval. In the retained 1,200-frame windows the 95th percentile was 21.4–21.6 ms, CPU time was 2.2–2.8 ms at that percentile and sampled GPU time was 0.59–0.83 ms. The longest frame intervals were 214 and 474 ms. These desktop runs encountered heavy system memory pressure, and they do not establish a steady 60 fps or performance on physical mobile hardware.

For a separate production check I ran the built solo game at High, 1280 by 720, with the 60 fps setting. I replayed the playground sequence directly into the running theme over 40.5 seconds, including eight clears, two quads, a back-to-back and a perfect clear. Across 2,725 theme updates the median interval was 16.3 ms and the 95th percentile was 17.5 ms. One interval exceeded 45 ms, reaching 81.8 ms. The theme's CPU time at the 95th percentile was 2.0 ms. This measures the timing of theme updates. Display presentation can differ.

The picker icon uses an Extreme capture at 900 by 900 with `t=12&icon=1&iconFov=54&iconYaw=0.35&iconPitch=-0.12&locks=2`. The 768 px crop begins at (55, 65) and fits the 512 px circular master. Run `node scripts/bake-theme-icon-runtime.mjs --sharp=<folder> cinder-drift` for its AVIF twin and `node scripts/bake-odyssey-passage-palettes.mjs` to refresh the portal colours.

Reproduce with `playground.html?effect=cinder-drift&board=1&demo=1&maxFps=60&profile=1&trackTimestamp=1`. For the delayed callback still, replace the demo and profiling flags with `t=13&event=crown&eventAge=1.36`.
