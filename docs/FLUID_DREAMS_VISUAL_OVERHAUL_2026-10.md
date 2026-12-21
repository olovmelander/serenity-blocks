# Fluid Dreams — the dreaming sea

Implemented 2026-10-08 on `feature/fluid-dreams-masterpiece`, with Three.js 0.186.1. A
from-scratch rebuild: it replaces the earlier theme in full (the 1,275-line theme class, the
raymarched metaball hero, the background and haze materials, the compute particles and their
WebGL2 stand-in, the GLSL twins, the post stack, the two playground effects and the two tests
that pinned them). Fluid Dreams keeps its identity — one great body of iridescent liquid adrift
in violet dusk, neon pink, electric cyan and gold, motes of light — and everything else is new.
This document records the shipped design and what was verified. It is a reference, not a
backlog.

## The picture

A sea of liquid light at violet dusk, seen from a little above its surface. The Great Drop
hangs upper left: a body of glass-clear liquid three metres across, ink turning inside it, a
film on its skin that shifts through pink, violet and cyan as it turns, held in the air on a
thread of liquid drawn up out of the sea. Its kin float far right over the dream sun, which
sits low on the sea line and lays a path of light on the water. Ink drifts through the sky,
stars show through it, and far out other drops hang on their own threads down to the sea line.
Every drop is a lens: each holds the sea line and the sun upside down.

![The sea at rest](fluid-dreams-overhaul/desktop-rest.webp)

The gameplay card covers the middle of the frame, so the picture is built for what stays
visible: the Great Drop to the left of it, the sun and the kin to the right, the near sea
below, the ink above.

![In game](fluid-dreams-overhaul/desktop-ingame.webp)

## The one idea

Everything liquid in the picture is one body. The sea, the Great Drop, its thread, a droplet in
flight, the jet where it lands: all of it is a single smooth distance field traced per pixel,
so liquid bridges to liquid when it comes near, thins to a neck and pinches off, by
construction. The board feeds that sea: a piece's colour falls into it and stays; a clear
carries what the sea is holding up the thread into the Great Drop.

## Event language

| Event | Response |
| --- | --- |
| Piece lock | A droplet in the piece's colour leaves the card where the piece locked, shedding a string of fine drops, arcs over and falls into the sea beside the card on that side. Where it lands a ring train runs out in the same colour, a jet stands up out of the crater and throws a bead from its tip (the bead hangs a moment, falls back and rings again), and the colour **stays** in the water as a stain of marbled ink that spreads and fades over about twenty seconds, so the sea round the board slowly fills with the colours of the pieces played. |
| Hard drop | The same, harder: three droplets, a bigger one between two small ones. The big one raises a taller jet and a wider ring and leaves the stain; the small ones splash and ring; the lens jumps. |
| Line clear | The cleared rows pour out of both sides of the card as fans of droplets at their own heights. A wave packet leaves the foot of the board, one crest per line, and runs out through the sea: every stain it crosses flares and lets go, and when it reaches the foot of the thread a bead of that light climbs to the Great Drop, which swallows it, swells and takes the colour. |
| Combo | The sea charges. The Great Drop grows and buds one satellite for every step of the chain (up to eight), each lit from inside and circling it; its ink and the sky's burn brighter; light pools on the sea under it; the mist rises faster. When the chain breaks the satellites sink back into it. |
| Four lines | The sea holds its breath: the swell flattens and the Drop gathers itself for a quarter of a second. Then it lets go of its thread and **leaps in an arc to a new home** (added 2026-10-18, see below), shedding fine drops, and dives in there. A crown of liquid stands up round the crater and each of its points throws a bead; a ring of split light crosses the sky; the wave goes out; what the crown threw comes back down as rain; and the Drop is lifted back into the air on the column that follows it, which thins to the thread again, and hangs there until the next four lines. |
| T-spin | The sea under the Drop winds into a funnel with spiral arms, and the Drop and its satellites spin up. |
| Perfect clear | The sea turns to glass for a few seconds and a wide pale ring opens overhead (after four lines, once the crown has gone up and its own ring has let go of the sky). |
| Level up | The dusk changes colours in about a second, under a breath of light: five palettes, cycled (amethyst dusk, lagoon, rose gold, ultraviolet, aurora mint), with a soft packet from the foot of the board. A new run starts on the first again. |

Combo here is the true consecutive-clear combo (one `ComboTracker` per player in
`FluidDreamsDirector`); the bus's `COMBO` event is cascade depth (ADR-0011). With several boards
on screen each lock leaves its own board, and the sea charges to the longest chain any board is
holding.

![Lock, hard drop, clear and chain](fluid-dreams-overhaul/desktop-events.webp)

![Four lines: the fall, the crown, the return](fluid-dreams-overhaul/desktop-quad.webp)

### The wandering Drop (2026-10-18)

Olov: the big blob always rose on the left and burst in the same place; it should come up and
burst at different, random places. Now every four-line clear gives the Drop a new home:

- `FluidDreamsWorld.pickSite()` draws a screen point in the open sea beside the cards and the
  stats bar, a height (`SITE.y`) and a distance (23–40 m), and keeps the first draw whose
  silhouette (1.4 radii, as the rest camera really draws it: `restBounds` takes the tangents
  from the eye, so a Drop near the frame's edge is wider) clears every card, the stats bar and
  the frame, whose thread stands in open sea, and which is at least 2.4 radii from where it
  hangs. Half the time the first half of the draws look only on the other side of the board.
  The sequence is seeded and reseeded on a seek, so captures reproduce.
- The choreography leaps it there: the fall takes 0.02 s longer per metre (at most 0.7 s more),
  leaves from rest, rises in an arc of up to 4 m and dives in at speed; the crown, the rings,
  the packet and the sky's ring all start at the new home, and the column lifts it there.
  Without a site (no room in the frame, or reduced motion) it falls where it hangs, as before.
- Its kin keep to the other side of the board: their anchor mirrors when the Drop takes their
  side, and they drift over on a critically damped follow (a few seconds; a seek stands them).
- The home survives a new run; a frame change that leaves no room where it was stands it at the
  composition's home. Playground: `quads=<n>` plays n four-line clears first.

### The sea's second pass (2026-10-20)

The rebuild's sea read as a painted floor: regular horizontal stripes out to a hard sea line,
nothing glowing in the water, and stains that went milky when the sea held many colours. All
of it is in `fluid-dreams-liquid.js` ([captures](fluid-dreams-overhaul/second-pass/)):

- **No more stripes.** The swell had two straight-crested trains; seen in perspective their
  crests ruled the open sea into bands. Now three trains with incommensurate wavelengths and
  headings, each with its phase bent by a slow sine across the sea (about 120 m long, two
  radians deep), so the crests curve and wander. The march and the shading read the same
  warped phase and its exact gradient (chain rule), so the traced surface and its normal agree.
  The finer wind-ripple layer (a tile that repeats every 3.2 m) is read in coordinates turned
  37° and its slope turned back, so the two ripple tiles no longer repeat in step.
- **Liquid light.** Threads of the palette's glow run under the surface: a ridge (`(1 − |2n −
  1|)⁷`) of a slow field warped by the stains' marble, coloured from glow to ink C, seen through
  the ripples and brighter as a chain charges the sea. They fade out with the pixel's footprint,
  because blurred far out the field sits at its middle everywhere and the same ridge would light
  the whole sea.
- **A sea line that dissolves.** The air between the eye and the sea took a hand-mixed colour
  darker than the sky just above the sea line, so the horizon was a step. It now takes the sky's
  own colour at the sea line on that bearing, and the haze is a little thinner (0.0027 per
  metre, from 0.0034): the far sea melts into a luminous mist that is the sky where they meet.
- **Stains keep their colours.** Overlapping stains take the hue of the strongest (weights
  cubed) and a level capped on its own (the Ocean recipe), instead of a sum that averaged seven
  piece colours to white. One stain reads about as it did; a full sea reaches 1.05, not white.
- **The four-line glare.** The surge's share of the bloom boost and the sun shafts is halved
  (0.4 and 0.3, from 0.8 and 0.6) and the sky flash lifts the sky by 0.3 (from 0.45): the milky
  veil they poured over the half of the frame the crown stands in hid the crown.
- **A latent fault, fixed.** The new gate (`tests/unit/fluid-dreams-shaders.test.js`) found the
  key light's direction, a module-level `.normalize()`, compiled to a WGSL var assigned only in
  the branch that first built it (a drop's lens): on sea-only pixels every later sky read took it
  as zero. The light sits behind the viewer, so no frame showed it; it is now a literal.

## How it is built

| File | Role |
| --- | --- |
| `fluid-dreams-core.js` | Three-free constants and maths: the ball table's groups and capacities, the union radii, event timings, the five palettes, where the picture's anchors sit on screen for an aspect. |
| `fluid-dreams-choreography.js` | Three-free: where every body of liquid is each frame. Owns the tables the material reads (balls, group bounds, ring trains, stains, wave packets) and moves them through time; closed-form in the clock and the event history. |
| `fluid-dreams-liquid.js` | The one material that traces the sea, every drop, the thread and the sky, and follows each ray for a few bounces. |
| `fluid-dreams-spray.js` | What is too fine for the distance field: the spray pool and the motes. |
| `fluid-dreams-tsl.js` | Hashes and the one baked noise tile (ripple height, its two slopes, ink). |
| `fluid-dreams-world.js` | Stands the picture up for the screen's shape, aims the board's events through the live camera, eases the palettes, owns the camera rig. Shared with the playground effect, so what is iterated there ships. |
| `fluid-dreams-director.js` | Renderer-free: stages bus events per player and resolves one lock and one clear per frame. |
| `fluid-dreams-composition.js` | Three-free: reads the live card, board and HUD rects and maps board columns and rows onto the screen. |
| `fluid-dreams-post.js` | One scene pass, bloom, one output pass, FXAA, grain. |
| `fluid-dreams-quality.js` | The six tiers. |
| `fluid-dreams-theme.js` | Lifecycle, renderer selection, settings, layout watch, GPU-loss recovery, capture flags. |

Techniques worth knowing before changing it:

- **One node renderer on both backends.** `WebGPURenderer` on WebGPU, its WebGL2 backend
  otherwise (or `?forceWebGL`). There is no `ShaderMaterial` left, so `fluid-dreams` is off the
  dual-state allowlist. Nothing uses compute or MRT: the particles that were a compute
  simulation are closed-form functions of the clock, and what blooms is chosen by a knee on the
  scene's own HDR.
- **One distance field, unions inside unions.** The field is an exponential smooth minimum,
  `d = −k·log(Σ exp(−dᵢ/k))`, which is order-independent (nothing pops when balls change places)
  and never overestimates distance. It is nested: the Great Drop's core and lobes join with a
  wide radius of their own (so the body is one smooth amoeba, not a cluster), each group of
  balls joins with its own radius (satellites and the crown bridge generously, a jet stays a
  slender column), and the groups meet the sea with a third, small one (the meniscus). A nested
  union costs one `pow` per group per step: `exp(−d_g/k) = (Σ exp(−dᵢ/k_g))^(k_g/k)`.
- **The union shades itself.** The same weights give the surface its normal (the
  softmax-weighted sum of the balls' own gradients: one pass, no finite differences), a blend
  factor "how much drop, how much sea" that the materials are mixed by (so a neck between a
  drop and the sea has no seam), and softly blended tint, glow and lens radius.
- **A ray marches only where liquid can be.** Balls are grouped (the Great Drop, its kin,
  event liquid left and right of the board); the choreography writes one bounding sphere per
  group each frame; a ray tests four spheres and marches only the interval where it crosses the
  groups it can meet, evaluating only their balls. The tables carry live counts, so a quiet sea
  costs no event work. Everywhere else the sea is the plane settled onto its swell in closed
  form. Far from every ball the march strides straight to the sea; near one it traces the union
  as it is. Below Ultra a mirrored ray meets only the Great Drop's body and thread, not its
  satellites or crown: on the integrated GPU that took the crown's frame from 17.7 ms to 12.8. Two traps that cost a frame each: a march must end just below the surface (nothing
  under the sea is seen), and one that *starts* under the surface has already passed the sea
  and belongs to the open-sea path.
- **A few bounces, one loop.** The fragment is a loop over bounces: trace, shade what is local
  (what the liquid transmits and emits), then continue along the mirror direction with the
  Fresnel weight. Sea → drop → sky stands the Great Drop in the sea; drop → sea → sky puts the
  sea in its belly. The shading code is emitted once, whatever the bounce count.
- **A drop is a lens.** The view ray is bent in at the surface, carried across the sphere that
  kisses the surface there (centre one blended radius down the normal, so the image stays whole
  on any lump of the union) and bent out again; the sky is read along the ray that leaves. On
  High and up it leaves three times, once per colour channel. Depth through the drop drinks
  light by Beer–Lambert, so a drop keeps its own colour; ink turns inside it, shifted against
  the surface by the bend.
- **The film.** Interference colours from the optical path through a thin film: a thickness
  that flows over the surface and sags toward the underside, seen at the angle of refraction,
  per colour channel. It tints what a drop mirrors and adds a sheen of its own, and the sea
  carries a fainter one.
- **The sea's detail is slope, not geometry.** The swell and a clear's wave packets are traced;
  ring trains, wind ripple (two layers of slopes baked into the noise tile and read at the mip
  the pixel's footprint asks for), a T-spin's spiral arms and the light that runs in them are
  added at shading. Rings, stains and packets are rows the choreography keeps current; the
  shader does no time arithmetic on them.
- **Everything is aimed through the live camera.** A lock's droplet leaves the card on the
  lock's own view ray and lands at a chosen distance on the bearing of a point beside the card,
  so it reads at any screen shape; where there is no sea beside the card (a phone, a row of
  boards) it lands under it.
- **Closed form first.** Flights, jets, rings, stains, packets, the plunge, the crown, the
  spray and the motes are functions of the world clock and event timestamps. Nothing is created
  at event time: events write numbers into pooled slots (a full pool gives up its faintest
  entry, and colour landing in colour joins it). `seek(t)` plus a fixed-step replay reproduces
  a frame.
- **HDR, single output.** The scene is scene-linear; a max-channel knee selects what blooms,
  and one output pass does the lens fringe, the calm zones on the card and HUD, bloom, shafts
  dragged out of the dream sun, a hue-preserving filmic curve, grade and vignette, followed by
  FXAA (the liquid is one full-screen material, so MSAA would have nothing to resolve), grain
  and dither. `usesMrtScenePass()` is false.
- **No MaterialX noise.** One tileable texture is baked on the CPU with its own mip chain.

## Assets

None. Every shape is the distance field or a quad, and the one texture is generated at build.
No model is loaded and Blender was not needed: there is nothing in the picture to model.

![The five palettes after the first](fluid-dreams-overhaul/palettes.webp)

## Tiers

| Tier | View-ray steps | Mirror-ray steps | Bounces | Lobes | Satellites | Crown | Mirror shows | Lens dispersion | Far drops | Motes | Spray pool | Bloom, shafts | FXAA |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | ---: | ---: | --- | --- |
| Minimal | 26 | 8 | 1 | 2 | 3 | spray only | sky only | off | off | none | 640 | off | off |
| Low | 34 | 12 | 2 | 3 | 4 | 6 points | body and thread | off | on | 220 | 640 | off | on |
| Medium | 44 | 18 | 2 | 3 | 6 | 7 points | body and thread | off | on | 520 | 768 | on | on |
| High | 56 | 24 | 2 | 4 | 8 | 8 points | body and thread | on | on | 900 | 1,024 | on | on |
| Ultra | 72 | 30 | 3 | 4 | 8 | 10 points | everything | on | on | 1,400 | 1,280 | on | on |
| Extreme | 88 | 38 | 3 | 4 | 8 | 10 points | everything | on | on | 2,000 | 1,536 | on | on |

Every tier keeps the whole picture and every event. Minimal also drops the stars and Minimal
and Low the second fold of the sky's ink. These are budgets, not measurements of frame rate.

![Minimal, Low on WebGL2, Medium and Extreme](fluid-dreams-overhaul/tiers.webp)

## Verification

- Unit tests: 168 new tests in four files (director 23; choreography 50; world 47; theme 48).
  The two tests that pinned the earlier theme's renderer and its WebGL2 particle stand-in were
  retired with those modules, and the dual-state allowlist lost its entry. A helper agent wrote
  most of the tests and reviewed the choreography and the world twice; its two reports listed
  eighteen faults and nits before any player met one (a ring of light that never faded after a
  small perfect clear, a Great Drop that jumped at both ends of its plunge and stepped in size
  when it swallowed, a drip replayed on every seek and the first drip of a fresh start lost,
  stains that shrank or slid when colour landed in them, a crown that overflowed its table with
  a chain held, clicks in the meditation mode that poured rows out of a card that was not
  there, a new run wearing the last run's palette, spray pools too small for the two lowest
  tiers, event groups at capacity in fast play). All are fixed. The behavioural ones are pinned
  by regression tests; for the first report the agent put each old defect back in memory and
  confirmed its test fails, and the five tests added after the second report were not checked
  that way.
- Whole suite: 687 files, 9,187 tests; one failure, in a file this change does not touch and
  that fails the same way on `main` on this machine (`odyssey-level-briefing.test.js` expects
  "250,000" and a Swedish locale prints "250 000"). CI is the authority for that one.
- Gates: typecheck; lint ratchet (793 errors against a baseline of 807: removing the old theme
  took fourteen with it, the new files add none; the baseline was left as it is); theme
  lifecycle audit; architecture fitness (three metrics lower: shader-material hits, files,
  resize listeners; baseline left as it is); dependency boundaries; production build with the
  boot-closure guard (the theme's chunk is 81 kB, 30 kB gzipped); IP-string gate; Pages artifact
  check; release gates: all pass. The palette gate fails on `main` and here for the same
  unrelated reason (Stillwater); Fluid Dreams scores 4/7 on it, as before (its piece colours
  are unchanged).
- Playground captures on WebGPU (RTX 3070 Laptop). The last set, 34 frames with no console
  error or warning: rest; a lock at three moments; a hard drop at two; a three-line clear over
  a stained sea; a chain of six; the four-line clear at six moments from the hush to the Drop's
  return; a T-spin; a perfect clear; a level change mid-ease and the four other palettes at
  rest; Minimal, Low, Medium and Extreme; High and Low on the forced WebGL2 backend; an upright
  430 × 852 frame at rest and through a four-line clear. A set of 37 taken before the last
  review fixes, equally clean, also held Ultra, Minimal on WebGL2, a 1584 × 640 frame and
  reduced motion. After the last set one thing changed in the shader: a branch written as a
  one-trip loop for an A/B went back to a plain branch (same arithmetic); the in-game runs
  below were made after that.
- In the real game (Electron, dev server, single player, `?unlockAll=1`): the theme starts on
  WebGPU, takes real hard drops from the keyboard (droplets, jets and stains in the pieces' own
  colours) and bus-injected locks, clears, a chain and four lines, survives a live quality
  change (High to Medium) and lets go of its canvas when another theme takes over. The same
  event script ran clean on the WebGL2 backend at Low, and at High on the integrated GPU.
  No console errors or warnings in any of the three.
- `scripts/validate-all-themes.mjs --theme fluid-dreams` could not be used: on a fresh profile
  the theme is locked by the collection added the same day, the script selects through the
  theme card, and its URL builder drops an `unlockAll=1` given with `--base-url`. It fails at
  "theme-card-selection-started" before the theme is ever asked to start. The lifecycle checks
  above were made with the in-game harness instead.
- **Second pass (2026-10-20).** Playground captures through Electron on this machine (WebGPU,
  `nvidia blackwell`, 1584 × 813) from a private dev server, no console warning or error in any:
  at rest, a sea holding sixteen locks' colours, a chain of six, a four-line clear at 2.4 s, the
  lagoon palette and Low on the WebGL2 backend ([second-pass](fluid-dreams-overhaul/second-pass/)),
  and a 430 × 852 portrait; also taken: the crown at 1.6 s, rose gold, Minimal and portrait Low on
  WebGL2. The 175 Fluid Dreams tests pass, with four more in the new shader gate (both backends at
  High and Minimal: no throw, warning, NaN/Infinity or stringified-node literal, no WGSL var read
  before it is assigned). `validate-all-themes.mjs --theme fluid-dreams --base-url` now runs, and
  passed (0 lifecycle failures, 0 console errors, 0 process failures); it refreshed
  `docs/theme-screenshots/fluid-dreams.png`. The pass adds a texture read, a few sines and a sky
  read per sea pixel and two sines per march step; its cost was not measured (other sessions'
  jobs shared the machine).

Observed, not measured. Playground, 1584 × 813, vsync off, other sessions on the machine:

| Median frame | RTX 3070 (WebGPU) | Radeon 610M integrated (WebGPU) |
| --- | ---: | ---: |
| High at rest | 2.5 ms | 9.0–9.4 ms |
| High, a hard drop's jet (frozen frame) | not taken | 10.3 ms |
| High, the crown standing (frozen frame) | not taken | 12.8 ms |
| High, a chain of eight (frozen frame) | not taken | 13.1 ms |
| Medium at rest / the crown | 2.4 ms / not taken | 7.0 ms / 9.5 ms |
| Low at rest / the crown | 0.9 ms / not taken | not taken / 7.4 ms |
| Minimal, Ultra at rest | 0.5 ms, 2.6 ms | not taken |
| High at rest on the WebGL2 backend | 2.2 ms | not taken |

From navigation to the first rendered frame, modules and pipeline compile included: about
1.5 s on the RTX (3.6 s on its WebGL2 backend) and 4–5 s on the integrated GPU. On the RTX the
tiers from Medium to Extreme all sit near 2.5 ms because the bloom chain, not the liquid, sets
the cost there. The whole game ran at the 120 Hz frame cap on the RTX at High and on its
WebGL2 backend at Low, and at 74 and 98 fps in two runs at High on the integrated GPU.

Not verified: GPU cost per tier through the theme perf lane (ADR-0016); physical phones (in a
390-pixel-wide window the board covers all but two slivers of the picture, as it does for
every theme); local multiplayer and Infinity layouts in a capture (their routing is
unit-tested only); the icon on an Odyssey level orb; sessions of several hours.
`docs/theme-screenshots/fluid-dreams.png` showed the previous artwork until the second pass's
validator run refreshed it (2026-10-20).

## Reproduce

Run `npm run dev:playground`, then:

`/playground.html?effect=fluid-dreams&t=20&quality=High&board=1`

Add `event=lock|drop|clear|quad|twist|perfect|levelUp` with `eventAge=<s>`, and `combo=<n>`,
`level=<n>`, `lines=<n>`, `u=<0..1>`, `row=<r>`, `color=<hex>`. `locks=<n>` plays n locks first,
so the sea is holding their colours when the event fires. `demo=1` (without `t`) plays a
looping script. `parts=liquid,motes,spray` draws only the named parts; `tune=key:value,...`
overrides tier fields for an A/B (`tune=dispersion:0,mirrorExtras:1`); `falseColor=1` bands the
pre-tone-map peak; `noPost=1` shows the raw scene; `forceWebGL=1` uses the WebGL2 backend;
`reduce=1` is reduced motion. In the game: `?fluidDreamsTime=`, `?fluidDreamsFixedDt=`,
`?fluidDreamsParts=`, `?fluidDreamsFalseColor=1`.

The theme icon is a frame of the scene itself, a lock's droplet in flight beside the Great
Drop:

`/playground.html?effect=fluid-dreams&t=20&quality=High&board=1&event=lock&eventAge=0.3&u=0.2&row=8`

captured at 1584 × 813, cropped to a 542-pixel square centred at (0.215, 0.455) of the frame
(clear of the mock card), given a colour lift (contrast 1.14, saturation 1.24, brightness 1.08)
and baked as a 512 px circle on a transparent ground. The same file is kept at
`public/assets/themes/fluid-dreams-theme-icon.png`. Two other candidates were baked beside it
(the Drop at rest, and charged by a chain of six with its satellites):

![Icon candidates: at rest, a chain of six, a lock in flight (shipped)](fluid-dreams-overhaul/icon-candidates.webp)

The playground also has an icon lens (`icon=1` with `iconFov`, `iconYaw`, `iconPitch`), which
turns a longer lens to the Great Drop in a square frame; it reads paler than the game's own
view, which is why the icon was cut from that view instead.

## Captured previews

![Portrait: at rest and a four-line clear](fluid-dreams-overhaul/portrait.webp)

## The living sea (2026-11-25)

Olov asked for an audit of everything the theme is made of and a pass that makes it one of the
game's most striking: varied over time, a distinct effect for every event with the biggest
moments the most spectacular, smooth, and easy to play in front of. Where this section and the
ones above differ, this one holds.

### What the audit found

From 24 captures of the theme as it stood (five dusks, every event, three tiers, both backends):

| Part | What was weak |
| --- | --- |
| The ink overhead | One soft field added to the sky as light: no body, no lit side, no edge. It slid as one sheet and never changed shape. |
| Stars | One layer of even white specks, the same everywhere in the sky. |
| The dream sun | A white disc and a glow, always at the same height. |
| The far forms | Nine flat discs on hairs, a few pixels across, four of them behind the card, the stats bar or outside a 16:9 frame. |
| The kin | Three drops that bobbed in place. Nothing else floated in the sky. |
| Time | Only the palette turned (five dusks, 100 s each). Cloud cover, the sea's run, the sun and the sky's furniture never changed, and nothing happened unless the player made it. |
| One, two and three lines | The same wave packet, one crest more each: the commonest scoring events were the hardest to see and to tell apart. |
| A twist | Rings at the Drop's foot, close to a lock's. |
| A back-to-back | The kin brightened. |
| A perfect clear | A pale ring round the Drop that showed as one stray band of rainbow beside the card. |
| Four lines | Strong already (the leap, the crown, the ring), but the sky took no part and the crown stood as a ring of thimbles. |
| A chain | The satellites were lamps: flat discs of pastel. |
| A run's end | Nothing: the sea was simply reset. |
| Spray | Short square streaks that read as confetti. |
| Piece colours | Three pairs a few degrees of hue apart: S and O both cyan, T and L both pink, I and Z both gold. |

What already worked was kept as it was: the one distance field, the Great Drop and its thread,
the lens and the film, the sea's swell and veins, the lock's droplet, jet and stain, the leap to
a new home, the five dusks.

### What changed

**A sky with a life of its own** (`fluid-dreams-sky.js`, three-free, and `fluid-dreams-sky-tsl.js`):

- **Five airs** turn on their own clock beside the five dusks (113 s against 100 s, so a pairing
  takes over an hour to come round), and a level is two airs on (and one dusk), eased in over
  about six seconds:

  | Air | What it is |
  | --- | --- |
  | Clear dusk | The sky as it was: scattered ink, the stars out. The look at the start of every run. |
  | Ink tide | A ceiling of ink lit from the sun's side, few stars, the sun low under it. |
  | Glass calm | The sea nearly still, mist on the sea line, the sun half sunk and wearing a ring, the star river bright. |
  | The bloom | Bubbles out in numbers, the motes thick, the light in the sea at its brightest. |
  | Long swell | A heavier sea, bars of cloud along the sea line, the ink racing, the sun at its highest. |

- **The ink is a body.** It hides some of what is behind it, is lit on the side the sun is on
  (the same field read a step toward the sun in the ink's own plane), keeps a deeper heart, and
  its edges are torn by a finer field, as ink in water. Its layers move at different rates, so
  it forms and melts instead of sliding (gotcha #1512). **Bars of cloud** lie along the sea line,
  drawn from the side (gotcha #1513), dark against the dusk and burning near the sun.
- **The star river**: a great circle where the stars crowd, with a milk of light in the ink's
  colours, leaning one way and the other over a quarter of an hour. Stars are warm, pale or the
  sea's cyan.
- **The dream sun** rides up and down the sea line (0.7° to 5.7°, part by the air and part by a
  289 s wave of its own) and wanders a little. It has a limb in the sea line's colour and a ring
  it wears in mist.
- **The far forms** are bodies of revolution now, so each is the lens it should be without a
  march (gotcha #1438): a body, a thread flaring at both ends, some with a bead above. They bob
  and breathe, stand where a 16:9 frame shows sea, and flare when an event's light reaches them.
- **Bubbles** drift through the sky behind the drops (gotcha #1439): up to 14, thin skins with
  film colours and the sun on them twice, each on a seeded life of its own.
- **Things happen by themselves**, about every 27 s: a falling star (beside the card, under the
  frame's top, falling away from the card, seven in ten on the side away from the sun), a train
  of bubbles rising out of the sea (one train at a time), a shoal of light passing under the
  surface near the viewer, a far form sinking and coming up changed, a fountain far out. Never
  during a four-line clear.

**Events, each its own:**

| Event | What it adds now |
| --- | --- |
| Hard drop | Its landing throws a coronet: a ring of beads to one height. |
| One line | As before (the packet, the pour, the bead up the thread). |
| Two lines | A fountain of the sea's own liquid stands up either side of the card (15 m out on the open sea's bearing, past the stats bar): a column that thins as it climbs and parts into beads at its top. |
| Three lines | Two fountains each side, the outer pair a breath behind. |
| Four lines | The sky answers: a pillar of light stands on the crater, a ring runs out through the ink and pushes it, the far forms flare as it reaches their bearing, the bubbles it meets burst, the crater glows in dreamfire. The crown's points are slimmer and splay. |
| A chain | The satellites are lenses with a little light, not lamps. The Great Drop holds a seed of light at its heart that burns as the sea charges. |
| A twist | The thread winds into a corkscrew that climbs, and the ink over the funnel turns with it. |
| A back-to-back | A string of beads leaps from the largest of the kin across the sky into the Great Drop, which swallows it; the far forms flare. |
| A perfect clear | The sea turns to glass (as before), the ink draws back, the stars come out, the sun opens a double halo and the motes pour upward. The pale ring round the Drop is gone. |
| Level up | A front of light opens from the sun and crosses the sky, lighting each far form as it passes; the ink races; the air moves two on. |
| A run's end | The sea lets go: one long ring leaves the foot of the board and the dusk falls for a moment, then lifts. |

Also: two small companions circle the largest of the kin; the spray is round beads with a thin
tail (gotcha #1781); the pieces wear seven hues at least 36° apart (S coral `#FF6B57`, Z mint
`#5CF2A2`, L azure `#5B8CFF`; I, O, T and J as they were), 0/7 on the palette gate.

### How it is built

- `fluid-dreams-sky.js` owns one table (two rows per far form, then two per bubble: one array,
  gotcha #102) and the numbers the world copies into uniforms. Airs, the sun, the bubbles' lives
  and the happenings are closed-form in the clock; events are stamped times. A seek reproduces.
- `fluid-dreams-sky-tsl.js` is the sky function. The liquid inlines it at four call sites, so it
  is read in four **modes** decided in JavaScript, each built with only what that reader can
  show: `full` (a view ray that met no liquid), `mirror`, `lens`, and `air` (the haze's colour on
  the sea line, which now costs no texture read). Regional terms sit under branches on what
  they read. Gotcha #1106.
- The choreography tells the world what the rest of the picture should know through `notify`
  (`impact`, `answer`, `perfect`); the world routes it to the sky.
- Frame-wide light added here (the level's front, the pillar) is scaled by `flashScale()` where
  the world writes it (ADR-0021).
- One trap worth knowing: the sun is placed in `updateCamera` (`sky.placeSun`) before the shafts'
  origin is projected from it. Placed in `update`, the shafts ran a frame behind the sun, and a
  frame held on a still clock was not still (the world test for that caught it).

Tiers:

| Tier | Ink lit and torn | Bars | Bubbles | The sea mirrors the bars | The sea mirrors the bubbles |
| --- | --- | --- | ---: | --- | --- |
| Minimal | no | no | 3 | no | no |
| Low | no | yes | 6 | no | no |
| Medium | yes | yes | 9 | no | no |
| High | yes | yes | 12 | yes | no |
| Ultra, Extreme | yes | yes | 14 | yes | yes |

Ball table: the Great Drop's group holds 48 (it held 36), the event groups 26 each (16); 14 jet
slots (8). A fountain is a flourish and a lock's jet is the lock's own answer, so a fountain
stands only while four jet slots and nine balls of its side's table are left for the locks
(`FOUNTAIN_SPARE`): in fast play fountains thin out, and nothing standing is cut for one.

What the sky does by itself is not play's: a new run does not cut a falling star, a train of
bubbles or a sinking form short (`FluidSky.reset` ends events only; a seek starts both over).

A helper agent wrote the tests beside the work (the theme's tests went from 196 in five files to
299 in six; `fluid-dreams-sky.test.js` is new). Its tests caught faults no capture showed: a
calm air's sea heaving when a new run reset it to the old rest swell; a frame's gap in
`isBusy()` between a run's end being asked for and its dusk rising; a run's end asked for and
then replayed after a seek; the shafts aimed by the air from before a seek on the first frame
after it; a replay that differed in the ninth decimal because a seek kept the level's step from
before; and fast chains asking for more fountains than their side's table and the jet pool
held, so a fountain lost its top and a standing jet lost its slot. In the sky: nonsense that
stayed for good (a seek to no time or a frame of no length left the ink's clock NaN, a level with
no end the air's step, an impact or a twist with no place a light's place); a form that came up
from a sink with a bead it never had, poking through the top of the band the shader draws forms
in; the next train of bubbles cutting the rising one off; burst bubbles all back between two
frames on a new run; a swell's tail leaving the far forms a ghost of a flare; and stale numbers in
the bubble rows nobody draws, which made two replays of one frame differ.

### Blender

Not used, on purpose. Everything in this picture that has a shape is liquid, and what makes it
read as liquid is that it merges, necks, pinches off and bends the picture behind it. A mesh
would do none of that and would have no place in a frame that is one traced material with no
depth buffer. The far forms were the one candidate for a baked asset; as bodies of revolution
their lens is exact, they follow the live palette, and they can sink, breathe and flare.

### Verified

- Playground, private dev server, headless Chrome on the RTX (WebGPU, `nvidia blackwell`),
  30 fps cap, console clean in every frame: the five airs; every event (hard drop, one to four
  lines, a chain of six, a twist, a back-to-back, a perfect clear, a level, a run's end); each
  happening; Minimal, Low, Medium, High and Ultra; Low, Minimal and High on the forced WebGL2
  backend; an upright 430 × 852 frame at rest and through four lines; reduced motion.
- The real game in the same Chrome (WebGPU, High, single player): boots, takes real hard drops
  from the keyboard, then three lines, four lines, a twist with a back-to-back and a level
  through the world. No theme warning or error.
- Cost, from the playground's own GPU timestamps at a 30 fps cap, old and new interleaved from
  two dev servers (the RTX clocks down between capped frames, so these are noisy; they answer
  "did it get dearer", not "how fast is it"):

  | 1584 × 813 | Before | After |
  | --- | ---: | ---: |
  | High | 0.62 to 0.80 ms | 0.80 to 0.83 ms |
  | Low | 0.43 to 0.52 ms | 0.49 to 0.55 ms |
  | Minimal | 0.25 to 0.31 ms | 0.28 to 0.29 ms |

  Before the regional gates Minimal read 0.36 ms (+43 %).

Not verified: the integrated GPU (headless Chrome kept the RTX with `--force_low_power_gpu`),
an uncapped measurement, events' frames on any GPU's timer, a physical phone, local multiplayer
and Infinity layouts in a capture, the theme watched in motion by a person. The theme's icon and
`docs/theme-screenshots/fluid-dreams.png` still show the older sky.

### Reproduce

`/playground.html?effect=fluid-dreams&t=20&quality=High&board=1&maxFps=30`, with `air=<0..4>`,
`happen=0`, `event=clear&lines=2|3`, `event=b2b`, `event=spin`, `event=perfect&lines=2`,
`event=crown`, `event=over`, `event=happen&kind=star|bubbles|shoal|sink|fountain&seed=<n>`.

![The five airs](fluid-dreams-overhaul/living/airs.jpg)

![Events](fluid-dreams-overhaul/living/events.jpg)

![In the game: real hard drops, the sea holding the pieces' colours](fluid-dreams-overhaul/living/ingame.jpg)

![In the game: four lines](fluid-dreams-overhaul/living/ingame-four-lines.jpg)

## Fluid Dreams, 21 December 2026

### Visual audit

I compared the scene at fixed times with revision `9344c64d3`, then checked it around
the game board. The most useful comparison was the first 12 seconds. The silhouette
of the Great Drop, the pause before a dive, and the way a piece leaves its own colour
in the sea were already strong. The pale veil over the right half of the sky made
the low sun, clouds and bubbles blend together. The smaller forms were hard to
separate from the pink horizon. The face of the Drop had little internal contrast,
and its connection to the moving water was easy to miss.

Several clears shared a similar spray and bright wash. It was easier to tell them
apart by counting the lines on the board than by watching the water. In a live game
the score panel obscured the orbiting group, and a tall phone well covered the Drop.
The bright sky also competed with the queue. These layout problems were less
obvious in the playground's mock layout.

![The Drop, the smaller forms and the sunset at 12 seconds](fluid-dreams-overhaul/december/sea.webp)

### Changes to the scene

- Two moving caustic bands fold through the glass. Cool skylight and a warm rim
  describe the edge, with small glints climbing the slender stem. Small wavelets
  connect its foot to the reflection. The body, stem, crown and jets still belong
  to the same liquid field. Keeping these surfaces procedural lets them join,
  stretch and separate during a dive without swapping in a baked mesh.
- The distant field now has 18 forms, up from 10. Heights, spacing, beads and
  proportions vary. A swell travels along the horizon while each form breathes
  independently. Broken reflections sit just below the waterline.
- A darker violet foreground gives the reflected pink ridges and the sun's
  glitter room to show. The solar disc keeps a defined edge. Less bloom and
  grain leave gaps of deep blue between the teal clouds. Thin-film bubbles,
  sharp stars and softer drifting motes have different scales and highlights.
- The five existing colour moods and weather changes carry on. Two overlapping
  cycles of about 27 and 78 seconds bend a luminous current across the sky
  within a single mood. Play adds heat to the water and light to the Drop.
- A shooting star follows a great circle so its tail holds together. Bubble
  trains rise from the water, a shoal passes below in curved strands, a distant
  fountain fans into three throws, and a sinking form glows as it returns.
- The solo well has a dark interior with a cyan to rose rim. The queue, level
  gauge and score panel pick up the same light. Danger and special board styles
  retain control. The orbiting forms have space beside the score panel. During
  tall solo play the Drop shrinks above the queue and stays there through clears.
  Removing the board restores the large portrait composition.

![Solo game after five hard drops](fluid-dreams-overhaul/december/solo.webp)

### Reading the events

| Moment | What to watch for |
| --- | --- |
| Piece lock | A coloured bead trails fine droplets and leaves a stain and a ring. |
| Hard drop | A faster triplet makes a denser trail and an evenly spaced coronet. |
| Single | Pink pours from the row and shallow cyan skips run out to both sides. |
| Double | Two cyan fountains bow away from the board. The tips land beyond their bases. |
| Triple | A taller pair rises first. Rose outer jets follow and curve back toward the first pair. |
| Four lines | The Drop pauses, dives and throws up a curling liquid crown. Staggered gold and blue sprays, two twisting columns of light and a split ring carry the impact outward. |
| Cascade | Alternating skips chase the crest in up to three beats. |
| Sustained combo | The stem fills, satellites gather and the submerged veins brighten with the chain. |
| Spin without a clear | A short eddy forms around the Drop. |
| Twist clear | The sea funnels under the stem and a larger two-colour spiral opens overhead. |
| Back-to-back | Gold and blue beads arc from the orbiting group on different flight times. During a plunge the surge carries the accent while the target is underwater. |
| Perfect clear | Light opens in a fan around the sun as the sea stills. A late perfect-clear notification adds the crown without replaying the rows. |
| Level up | A two-colour front crosses the sky and lights successive distant forms. |
| Game over | The colour cools toward violet, the water settles and the motes slow before the dusk lifts. |

![The rising crown at 1.6 seconds](fluid-dreams-overhaul/december/crown.webp)

![The sun during a perfect clear](fluid-dreams-overhaul/december/sunburst.webp)

### Verification and limits

Use `playground.html?effect=fluid-dreams&maxFps=30&hud=0&t=12` on the dev server.
Try `t=120`, `241`, `344` and `421` for later moods. At `t=18` append
`&event=quad&eventAge=1.6`, `&event=twist&eventAge=0.55`,
`&event=perfect&eventAge=1.3` or `&event=cascade&lines=1&combo=3&eventAge=0.5`.
Replace the fixed time with `demo=1` for the 36-second sequence. The four-line
clear starts at 18.6 seconds, the back-to-back twist at 28, the perfect clear at
31 and the level change at 34.

Chrome screenshots covered WebGPU and WebGL2, including portrait, Minimal and
the brightest clears. Live solo checks used 1440 × 900 and a 390 × 844 viewport.
The phone check used desktop emulation. No TSL warnings or GPU validation errors
appeared. Reduced motion suppresses extra sprays and travel. Reduced flashing
scales the large light effects. The preset ray budgets, particle capacities and
render pass count are unchanged. Minimal keeps its lighter spray-only crown.

In an isolated 38-second High WebGPU playground run at 1440 × 810 on NVIDIA
Blackwell, 1,057 frame intervals measured 34.3 ms median, 38.1 ms at the 95th
percentile and 39.2 ms maximum after rendering began. The CPU update and submit
time was 2.4 ms at the 95th percentile. The 35 sampled GPU timings measured
0.82 ms at that percentile. The cap was 30 fps. Some earlier headless runs had
isolated gaps of up to 810 ms between frames. The browser reported no matching
long JavaScript task in the traced run. The cause remains unconfirmed. These
measurements exclude initial shader warm-up and do not establish an uncapped
frame rate or performance on integrated or mobile GPUs.
