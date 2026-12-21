# Chiral Gold — the two towers and the black water

## December 2026 review and revision

The October record below describes the starting point. The December pass keeps the
opposite winding of the towers, the studio reflections, the rising alloy transitions,
the row-height cues and the gold leaf. The comparison used the same view at 12 seconds
and separate solo runs after five drops.

### What changed and why

| Area | Finding | Revision |
| --- | --- | --- |
| Ribbons | The brightest strips merged into broad yellow patches. | Broader folds, dark reflective facets, a fine reeded inlay and edge highlights give the gold a readable cross-section as it turns. |
| Wire and beads | The wire turned in step with the ribbon, obscuring the depth of the braid. | Each cage slips relative to its tower. The beads, their lights and small star glints follow the same changing path. |
| Arches | Three plain hoops left the apex empty. | A double-threaded inner band, graduated rays, lozenges and a faceted star crown the opening. The ornaments share a mesh. |
| Atmosphere | Brown light filled the deepest shadows. Large foreground discs drew attention into the play area. | Cooler blacks, fine dust in drifting waves, restrained bokeh, moving curtains and two low horizon lights leave the centre dim. |
| Floor | Blur hid the metal, and the low-cost reflection could cut off the hoop. | Tighter reflections, narrow glints, subtle concentric waves and a corrected analytic fallback follow the pose above the water. |
| Glow | Bright pulses washed across nearby surfaces. | More selective glare and restrained colour fringing preserve the edges of the wire and the dark board. |
| UI | Similar amber pieces, violet panels and a translucent board made busy moments harder to read. | Distinct piece hues, an opaque-looking dark well, a gold-edged queue and score panel, and a dark ground under the chain count. The solo styling yields to danger states and specialised boards. |
| Motion | Repeated hits could spin both towers too fast. | The ring and towers ease toward speed limits. Overlapping twists carry through while the pending rotation stays bounded. Reduced motion damps the new drift, turns and figures. |

The five alloys now colour the sky and its reflection as well as the sculpture.
The 100-second world clock and level steps remain shared with the game. Between
changes, the curtains, horizon lights, glints and wire move at different rates.
The meshes and shaders follow the measured board margins, tower winding and current
quality tier. They need no new model or texture downloads.

The picker disc uses a fresh 512 × 512 transparent render of the left tower
at `t=63&quality=Ultra&icon=1`. Its centred view uses
`scale(1.235) translate(5%, 0)` with contrast 1.06, saturation 1.09 and brightness
1.06. The PNG master feeds both the AVIF runtime bake and the generated Odyssey
passage palette. Only the files under `src` are needed in this revision.

### Gameplay cues

Several clear sizes previously shared a silhouette, and hard drops mostly amplified
the ordinary lock. The line cue still originates at the actual cleared row. The extra
figures sit to either side of the well.

| Trigger | Visual cue |
| --- | --- |
| Lock | Piece-coloured sparks travel to the towers and a ripple spreads on the floor. |
| Hard drop | Two plumb lines descend and skip out across the mirror. |
| Single, double, triple | A clean row sweep, crossing arcs, then three branches of light. |
| Quad | A pause, a fan from each foot, ascending braids of gold leaf, then falling flakes. |
| Spin and twist clear | A tight curl for a spin without a clear, paired scrolls for a twist clear. |
| Cascade | Successive scalloped arcs follow the depth of the wave. |
| Combo and break | Rising threads frame the count. Falling trails accompany the break. |
| Back-to-back | Interlocking loops and travelling light open at the shoulders of the arch. |
| Level | A stepped fountain accompanies the next alloy. |
| Perfect clear | Two feathered wings unfold and stars travel down the crown. A delayed perfect-clear signal adds the finale without repeating the initial pause and camera movement. |

A bounded instanced strip mesh draws up to 88 curves, or 48 on lighter tiers.
New strokes reuse expired and fading slots before competing with longer figures.
The world packs active ripple and pulse data so empty slots cost no shader loop
iterations. Unit coverage includes both shader languages, the analytic and planar
reflection paths, event shapes, burst limits, wire alignment and clock seeks.

### Reproducing the review

Start the playground and use the following paths. Keep the 30 fps cap during checks.

- `/playground.html?effect=chiral-gold&maxFps=30&hud=0&t=12` gives the reference view.
  Use 145, 256, 322 or 450 seconds for rose, white, green and red gold.
- `/playground.html?effect=chiral-gold&maxFps=30&hud=0&demo=1` runs the 34-second event sequence.
- `/playground.html?effect=chiral-gold&maxFps=30&hud=0&t=12&event=perfect&eventAge=1.55`
  shows the wing spread. Use `event=crown` for the late signal.
- Append `&forceWebGL=1`, `&quality=Minimal` or `&reduced=1` for individual comparisons.

Chrome screenshots covered all five alloys, the event cues, Minimal through Extreme,
WebGPU and forced WebGL2, including 390 × 844 browser viewports. In the actual solo
game, the peak-brightness check triggered the perfect-clear effect over an occupied
board to keep the pieces and ghost visible for inspection.

On the local NVIDIA Blackwell adapter, a 21.6-second High playground sample at
1280 × 720 with the 30 fps cap measured 34.3 ms median and 38.0 ms p95 frame
intervals. Median CPU time was 1.9 ms and p95 was 2.7 ms. The short original sample
was 34.4 ms median and 38.2 ms p95 at the same cap. These are local pacing checks.
Physical phones, uncapped frame rates and live multiplayer sessions remain unmeasured.

## October 2026 implementation record

Implemented 2026-10-05 on `feature/chiral-gold-masterpiece`, with Three.js 0.186.1. A
from-scratch rebuild: it replaces the earlier theme in full (the 4,000-line theme class and its
WebGL twin, the sculpture, the compute particle systems, the GLSL shaders, the post stack, the
validation script and the tests) and supersedes the two earlier October records of that theme.
Chiral Gold keeps its identity — a dark hall, two mirror-image forms of gold either side of the
board, a great arc over it, gold dust in the air — and everything else is new. This document
records the shipped design and what was verified. It is a reference, not a backlog.

## The picture

A dark hall whose floor is still black water. Two towers of braided gold stand in it, one either
side of the board: three broad ribbons wound one way round a glowing core, inside loops of fine
wire wound the other way, with beads of gold sliding along the wires. The left tower is the
mirror image of the right, and they turn in opposite senses. Behind them a great open ring of
gold arches over the board, half sunk. Everything stands again in the water.

![The hall at rest, in the game](chiral-gold-captures/desktop-ingame.webp)

The gameplay card covers the middle of the frame, so the picture is built round it: the towers
stand in the margins the card leaves (they move and narrow as the layout changes), the ring
arches over it from behind, and the water below carries what the board drops into it.

## The one idea

The board is an anvil standing between two towers of gold, and everything struck on it becomes
gold that the towers take up. The towers are the two hands of one form, and so is everything
that happens to them: what turns one way on the left turns the other way on the right.

## Event language

| Event | Response |
| --- | --- |
| Piece lock | Sparks leave the board at the height the piece landed and fly to the towers, most to the nearer one, corkscrewing in with that tower's hand. Where they land a star opens and a pulse runs up and down the ribbons (the ribbons swell as it passes and the beads it crosses flash). A ring spreads on the water from under the piece's own column, in the piece's colour, bending the mirror as it goes. |
| Hard drop | The same, harder: more sparks, a stronger pulse, a splash from the water and a dip of the camera. |
| Line clear | Each cleared row leaves the board as a blade of light at its own height and sweeps up to strike both towers. Where a blade lands: a star, a pulse, and a spiral of gold leaf torn loose and carried round the tower in that tower's hand. The towers spin up and hold a glow, a front of light crosses the water, and a pair of comets leaves the ring's two feet to cross at its crown. |
| Combo | The hall takes heat. The towers' cores come up to white, the gold glows from within, everything turns faster, and the great ring opens band by band (at chains of two, four and six) into an armillary sphere. The chain's count is struck in gold beside the board ("×3"), stamped larger at each step. When the chain ends the heat drains from the top down and the count falls as leaf. |
| Four lines / perfect clear | A hush: every light in the hall drops for a sixth of a second. Then the ring ignites from its crown, the water is gilded outward from the board, and two sets of spiral arms of gold leaf, one of each hand, climb around the board through one another. Then it rains gold. |
| T-spin | Both towers turn once on the spot. |
| Level up | The next alloy is poured up the towers: fine gold, rose gold, white gold, green gold, red gold, and round again. |
| Music | Bass moves the water and the cores, treble the dust, a beat the ring's rim. Reduced motion switches it off, with the camera kicks and the hush. |

The board's rows are a gauge the towers carry: its floor lands just above the water, its top row
near the top of the frame. (On screen the board's lower rows sit below the waterline, where a
tower is only its own reflection, so a row is mapped to a height rather than projected.)

Combo here is the true consecutive-clear combo (one `ComboTracker` per player in
`ChiralGoldDirector`); the bus's `COMBO` event is cascade depth (ADR-0011). A chain's end is
learnt when the next piece locks, as the tracker defines it. With several boards on screen each
lock lands under its own board, and the hall takes the heat of the longest chain any board holds.

![Lock, clear, a held chain and the four-line strike](chiral-gold-captures/desktop-events.webp)

## How it is built

| File | Role |
| --- | --- |
| `chiral-gold-core.js` | Three-free constants and maths shared by the choreography, the shaders and the tests: the stage, the towers' curves, slot counts and timings, the alloys, heat for a chain. |
| `chiral-gold-tsl.js` | Hashes, the baked noise texture, the baked studio, the shared uniforms, the additive material and the instanced quad and strip. |
| `chiral-gold-helix.js` | The towers: ribbon and wire geometry, the gold, the beads, the core. |
| `chiral-gold-ring.js` | The great ring: three nested torcs, their comets and their tumble. |
| `chiral-gold-water.js` | The water: the planar mirror, the swell, rings, the clear's front, the gilding. |
| `chiral-gold-atmosphere.js` | The dark the hall ends in, the shafts of lit air over the towers, the dust. |
| `chiral-gold-fx.js` | Sparks, leaf, blades, flares, the four-line braid, the tally. |
| `chiral-gold-world.js` | Owns the uniforms, the parts, the camera rig and the choreography. Shared with the playground effect, so what is iterated there ships. |
| `chiral-gold-director.js` | Renderer-free: stages bus events per player and resolves one lock and one clear per frame. |
| `chiral-gold-composition.js` | Three-free: reads the live card, board and HUD rects, maps board columns and rows onto the screen, and places the towers in the room the cards leave. |
| `chiral-gold-post.js` | One scene pass, bloom, and one output pass. |
| `chiral-gold-quality.js` | The content tiers. |
| `chiral-gold-theme.js` | Lifecycle, renderer selection, settings, layout watch, audio levels, GPU-loss recovery, capture flags. |

Techniques worth knowing before changing it:

- **The gold is a real metal.** Metalness 1, with the alloy as its reflectance. Since 2026-10-15
  it is lit by `cgStudioMetal` (chiral-gold-tsl.js) on a `MeshBasicNodeMaterial`: the same sum
  three's `MeshStandardNodeMaterial` makes for a metal under this studio and no lights, without
  its general lighting model, whose node build froze the theme's start (pixel-identical; see
  THEME_PERF_FLEET_2026-10.md §9.6). One material per kind serves both towers and the ring's three
  bands, told apart per object. Polished metal shows nothing but its surroundings, so the hall is
  lit the way a goldsmith's bench is photographed: an HDR environment baked on the CPU (a key soft
  box, a fill, two tall strip lights, an overhead, two rims, a warm bounce from the water, a line on
  the far horizon, a faint glow from the room behind the lens and 34 pin lights), prefiltered once
  by the renderer. There are no scene lights and no shadows. The dark between the lights is what reads
  as metal; the studio turns slowly so the gold is never quite still.
- **One node renderer on both backends.** `WebGPURenderer` on WebGPU, its WebGL2 backend
  otherwise (or `?forceWebGL`). There is no `ShaderMaterial`, so `chiral-gold` is off the
  dual-state allowlist. Nothing uses compute.
- **The left tower is built as the mirror of the right**, vertex for vertex (x negated, winding
  reversed), and turns the other way, so both braids climb. A ribbon's section is a lens: a broad
  face whose normal is crowned more than its shape, so a highlight glides across it.
- **The mirror.** On Medium and up a planar `reflector()` renders the hall from the mirrored
  camera at reduced resolution with a mip chain; the water reads it through its own slope. The
  towers, the ring and the backdrop are on layer 0; everything else (water, dust, leaf, sparks,
  blades, flares, the braid, shafts, the tally) is on layer 1, which the mirror's camera does not
  render. Low and Minimal follow the mirrored ray analytically to the plane the towers stand in
  and to the plane of the ring instead.
- **Closed form first.** A spark, a flake, a mote, a bead, a comet and a ring on the water are
  each a function of the clock and of what was written when they were launched. Nothing is
  created at event time: events write numbers into ring-buffered uniform slots and preallocated
  pools, often dated a moment ahead (a tower's pulse is dated for when its sparks arrive, a leaf
  burst for when its blade lands). `seek(t)` plus a fixed-step replay reproduces any frame, and a
  test holds the same state at 30 and 240 frames a second.
- **Gold leaf is a mirror too.** Every flake is a tumbling quad whose brightness is how squarely
  it returns one of the studio's lights to the eye, so it flashes when it happens to face one and
  is nearly dark otherwise.
- **Every pool is always drawn** with dormant slots collapsed to zero size, so the first frame
  compiles every pipeline and the theme needs no warm-up roots. `usesMrtScenePass()` is false.
- **HDR, single output.** The scene is scene-linear; a max-channel knee selects what blooms (no
  MRT), and one output pass does the lens fringe, the calm zones on the card and HUD, bloom, star
  glints (the bloom dragged along both axes), rays from behind the board during the strike, a
  hue-preserving filmic curve that lets only the hottest cores roll to ivory, grade, vignette,
  grain and dither. An iris closes as the hall heats so its blacks and its colour survive.
- **No MaterialX noise.** One tileable texture is baked on the CPU; shared `Fn` helpers carry
  `setLayout`.
- **Nothing is downloaded.** The studio, the noise, every shape and the tally's glyphs (drawn
  with the page's 2D canvas in an italic serif) are generated at build time. No model is loaded,
  and Blender was not needed: the forms are parametric curves.

One shader lesson from this build is in the repo's TSL skill gotcha table: a glyph atlas indexed
with `fract()` jumps in UV at every cell boundary, the automatic mip selection picks the coarsest
level there and rules a line down each boundary; sample a fixed level.

## Tiers

| Tier | Ribbon steps | Wires / beads per tower | Mirror | Shafts | Dust | Leaf pool | Sparks | Braid | Bloom, stars, rays | Scene MSAA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Minimal | 120 | none | analytic | off | 500 | 360 | 96 | none | off | off |
| Low | 160 | 3 / none | analytic | off | 900 | 800 | 160 | 1,500 | off | off |
| Medium | 220 | 4 / 20 | 0.4 scale, 1 tap | on | 1,800 | 1,700 | 320 | 3,500 | on | off |
| High | 300 | 6 / 36 | 0.5 scale, 3 taps | on | 3,200 | 2,800 | 512 | 6,000 | on | 4× |
| Ultra | 380 | 7 / 48 | 0.65 scale, 3 taps | on | 4,800 | 4,000 | 768 | 9,000 | on | 4× |
| Extreme | 460 | 8 / 60 | 0.8 scale, 3 taps | on | 6,500 | 5,400 | 1,024 | 13,000 | on | 4× |

Low and Minimal bake the studio at half size. How many particles one event throws scales with
the tier as well (0.35× at Minimal to 1.5× at Extreme).

## Verification

- Unit tests: 102 new tests in four files (core, studio, composition and tiers 21; director 18;
  world and effects 42; theme 21). The five test files of the earlier theme were retired with it,
  `mobile-theme-canonical-quality.test.js` no longer lists Chiral Gold, the dual-state allowlist
  lost its entry and the mobile WebGL2 validation table lost its preset row. Whole suite: 557
  files, 6,419 tests. Every Chiral Gold test passes, and so does every shared test this change
  touched. The build machine was at 100% CPU from other sessions throughout: in the full run
  fourteen tests in files this change does not touch failed on their wall clocks (5 s test
  timeouts and one 300 ms bake budget). Run again in smaller batches a different handful failed
  each time, four files at the last count (the Odyssey forest sculptor, the Cosmic Expanse
  environment, the Odyssey world bake loader, the Stellar Drift reaction storm), and the same
  files fail the same way on the untouched `main` checkout under the same load. They need a
  quiet machine to be called green.
- Gates: lint ratchet (964 errors against a baseline of 1,070; the baseline was left as it is),
  typecheck, production build with the boot-closure guard, dependency boundaries, theme
  lifecycle audit, IP-string gate, Pages artifact check and release gates all pass. The palette
  gate fails on `main` and here for the same unrelated reason (Stillwater); Chiral Gold scores
  2/7 on it.
- Playground captures on WebGPU (RTX 3070 Laptop) at High: rest, lock, hard drop, clears of one
  to three lines, chains held at three, five, seven and twelve, a chain ending, the four-line
  hush, ignition, braid and rain, a T-spin, a level-up. Rest at Minimal and Low; a clear at
  Medium; the strike at Extreme; High on the forced WebGL2 backend; a 430 x 852 portrait frame
  through a clear at High, and at rest at Low on WebGL2. No console errors or warnings in any of
  them.
- In the real game (Electron, dev server, single player): the theme starts on WebGPU, stands its
  towers by the live card, aims its events at the live board, takes real hard drops and
  bus-injected clears, chains, a four-line strike and a level-up, survives live quality changes
  (High to Medium to Ultra) and lets go of its canvas when another theme takes over. No console
  errors or warnings. Observed frame rate of the whole game at 1600 x 852, with the machine
  busy: 74 and 119 fps at High in two runs on the RTX 3070; on the integrated AMD GPU, 56 fps at
  High, 64 at Medium and 122 at Low (Low renders at 0.85 scale).

Not verified: GPU cost per tier through the theme perf lane (the figures above are observed
frame rates on a loaded machine, not ADR-0016 measurements, and the two High readings differ by
half); the earlier theme's frame rate, for comparison; physical phones; local multiplayer,
Infinity and the meditation mode in a capture (their routing is unit-tested only); reduced
motion and the music's levels in a capture (unit-tested only); the tally's typeface on machines
without Georgia or another of its named serifs (it falls back to the system serif); sessions of
several hours.

At the merge, the same day: the figures above are for the branch at its own base. Merged onto
`main` as it stood after four more theme rebuilds had landed, the candidate gave 567 files and
7,382 tests. Ten files failed on their wall clocks under the same load, none of them Chiral
Gold's or a shared test this change touched; run again with generous time limits eight passed,
and the two left are bake-time budgets that measure the machine (the Odyssey forest sculptor's
300 ms and the cloud field's 1,500 ms). Lint on the candidate was 899 errors against a baseline
of 1,033, the same count as `main` without this change. The typecheck, the build with its
boot-closure guard, the shipping checks and one more run in the real game were repeated on the
candidate and passed.

## Atmosphere pass (2026-10-21)

The owner asked to keep improving the visuals, effects, atmosphere and graphics. Full-resolution
captures showed the gold itself in good shape and the hall around it weak: the dark the gold
should stand against was a brown veil, and the water at rest was invisible except as broken
reflections. This pass is about the hall. The towers, the ring, the events and the tiers are
unchanged.

![Before and after, the hall at 1600 × 900](chiral-gold-captures/atmosphere-hall.jpg)

- **A dark hall.** Isolating each part showed where the veil came from: the backdrop's two amber
  pools behind the towers were broad (they reached a third of the frame each side) and the
  bloom spread the towers' light wide on top. The pools are now narrow and low, the backdrop's
  base and the grade's amber lift in the shadows are halved, and the bloom radius is 0.12 (was
  0.26), so the glow hugs the hot gold. The gold reads brighter for it with no change to its
  material.
- **Beams from above** (`chiral-gold-atmosphere.js`, `createShafts`). The vertical cones over the
  towers drew as soft brown curtains. Each tower now has a beam slanting in from a lamp high
  above the hall's outer corner (the left one the mirror of the right), and its light is
  computed per pixel from the line the eye looks along: how close that line passes the beam's
  axis against the beam's radius there gives the chord through it, so the beam has an even body
  and a defined edge like a real one, brighter toward the lamp, with faint threads of dust and
  slow billows of haze in it. The beam goes down into the water (the opaque surface cuts it as a
  floor does), and where it lands the water takes a soft pool of its light. Same tiers as before
  (Medium and up); `BEAM`, `beamFrame` and `beamRadius` are exported so the water reads the same
  beam.
- **The water.** At rest it now shows as a surface: a thin warm line along the far waterline
  (the backdrop's, so the water mirrors it into one line), fine crests of light on the rings each
  tower stirs (on every tier, including the analytic mirror of Low and Minimal), a thread of
  light where each braid goes into the water, and the beams' pools. The swell is about a third
  calmer (it broke the reflections into heat haze), and the mirror has a floor of blur
  (mip 1.25, was 0.45): the thin wires aliased into dotted lines in the half-size reflector, and
  water never returns a perfectly sharp image.
- **Dust.** The nearest motes start 2.5 m further from the lens and a mote's bokeh disc can open
  to 2.4 % of the frame height (was 3.4 %): the largest discs had filled the corners with grey
  coins.

Verification: the five Chiral Gold suites (112 tests), typecheck, the lint ratchet (at
baseline), the palette gate, the theme lifecycle audit and import boundaries, and
`scripts/validate-all-themes.mjs --theme chiral-gold` (PASS, 0 console errors; its real-game
screenshot `docs/theme-screenshots/chiral-gold.png` is refreshed). Playground captures at rest,
in a chain of five, a clear, the four-line strike and in rose gold (before and after below), on
Minimal, Low, Medium, High and Extreme, on the forced WebGL2 backend, and in a 430 × 852 portrait
frame, all without console errors. Frame cost against `main` in interleaved runs in the
playground: the same within noise on the RTX (0.6–2.5 ms at 2560 × 1440, run to run) and on the
integrated GPU (about 4.8 ms at rest and in the strike once its clocks settle; single runs there
swing between 5 and 17 ms).

![Before and after: the hall, at rest, a chain of five, a clear, four lines, rose gold](chiral-gold-captures/atmosphere-before-after.jpg)

## Reproduce

Run `npm run dev:playground`, then:

`/playground.html?effect=chiral-gold&t=44&quality=High&board=1`

Add `event=lock|drop|clear|quad|twist|perfect|levelUp|break` with `eventAge=<s>`, and
`combo=<n>`, `level=<n>`, `lines=<n>`, `row=<r>`, `u=<0..1>`, `color=<hex>`. `demo=1` (without
`t`) plays a looping script. `parts=` draws only the named parts (`sky`, `water`, `towers`,
`ring`, `shafts`, `motes`, `leaf`, `sparks`, `blades`, `flares`, `braid`, `tally`);
`falseColor=1` bands the pre-tone-map peak; `noPost=1` shows the raw scene; `forceWebGL=1` uses
the WebGL2 backend. In the game: `?chiralGoldTime=`, `?chiralGoldFixedDt=`,
`?chiralGoldParts=`, `?chiralGoldFalseColor=1`.

The theme icon is the left tower at rest through the playground's icon lens, which draws the
braid alone (no wires, beads, blades or tally):
`/playground.html?effect=chiral-gold&t=63&quality=Ultra&icon=1` in a square window, cropped to
90% of the frame around its centre, given a colour lift (contrast 1.22, saturation 1.12,
brightness 1.02) and baked as a 512 px circle on a transparent ground. The same file is kept at
`public/assets/themes/chiral-gold-theme-icon.png`. The unreferenced SVG of the earlier icon was
removed.

## Captured previews

![The four-line strike: the braid climbing, and the rain after it](chiral-gold-captures/desktop-strike.webp)

![Portrait: a chain of four on a phone-shaped frame, and the Low tier on WebGL2](chiral-gold-captures/portrait.webp)
