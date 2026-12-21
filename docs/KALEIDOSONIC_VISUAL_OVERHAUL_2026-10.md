# Kaleidosonic — a new theme in Singing Bowl's place (2026-10-13)

## Kaleidosonic in play · 21 December 2026

The November gallery already had a strong silhouette. Chains of pearls lead into the distance, a pink jewel hangs beside the board and a good run folds the view into a kaleidoscope. The review below compares that version with the December revision at the same time and event age. The quiet passage is on top and an eight-link perfect clear is below. The earlier renders are on the left.

![Before and after at ten seconds, at rest and one second into a perfect clear](kaleidosonic-captures/prism-comparison.jpg)

### What changed

* **Journey and colour.** On successive trips through the lattice the same distant arches blended into the magenta fog. Two moving crests of light now separate the cool distance from the warmer foreground. The lens eases on 39 and 67 second cycles, independent of the 84 second passage and the six palettes that advance every 100 seconds or with a level. The pace of the light responds to play. The view settles as a perfect clear holds.
* **Columns and orbs.** The grid broke up at changes of axis on nearby pearls. Fine green wires now follow the surface continuously. Cool reflections, warm edges and moving bands of light pick out successive spheres and the braids between them. Small glass lights have a crescent and an orbiting spark. Nearer points drift past, soften into discs or stretch along the direction of a dive.
* **Gem and star.** Bloom hid the cuts at peak brightness. The larger crystal shows split reflections from the far face. Six pink rays alternate long and short blades with fine edges and a softer glow. The facets, star and reflections share the same procedural lens, including through the mirror folds. Tighter colour separation during dives keeps the outlines sharp.
* **Gameplay.** The real portrait queue occupied the jewel's anchor and the score strip covered impacts. Both effects now use the margins on that layout. The regular solo board has a darker plum well, a rose edge on the next piece and a thin rose-to-jade highlight above the score. The seven piece colours and the danger and still-air treatments keep their own roles. The picker uses a render of the same crystal.

![Keyboard hard drops in the game at 1360 × 850 and in a 390 × 844 browser viewport](kaleidosonic-captures/prism-game.jpg)

### Reading the events

Several clears used similar thin outlines. A zero-line spin and a clearing twist also shared a figure. The new forms can be distinguished by their motion and silhouette when the camera is still. The rows below follow the contact sheet from left to right. The dark rectangles in these isolated replays stand in for the board and score panel.

| First | Second | Third |
| --- | --- | --- |
| Single rings a dotted bell with a fine inner rim | Double crosses two orbits | Triple opens a folded trefoil |
| Four lines dive through square gates | Cascades send scalloped waves across the last clear | A level change opens seven flutes in the incoming colour |
| A spin winds one tight scroll | A clearing twist opens three arms and turns the view | A broken chain draws six trails back to the gem |
| Lock blooms in the piece colour with a ring of sparks | Hard drop leaves twin trails and throws shards in arcs | Back-to-back answers with broken, counter-rotating rings |
| Two links open the first mirror | Five turn the folded view | Eight bring the full set of reflections into play |
| Perfect clear aligns the mirrors around a ten-point sun | A late crown adds twelve golden points to the ringing clear | Game over draws the star down to a violet ember |

![Eighteen event and combo replays with the board and HUD masks visible](kaleidosonic-captures/prism-events.jpg)

### Rendering checks

The star uses the temple's visibility in the existing colour target's alpha channel. One instanced draw handles both ambient lights and the active strikes. Particle counts vary by quality and each slot uses the same seeds so a change in strike order preserves the current flight. Both layers respect the retained depth mask. A fixed eight-link perfect clear at 960 × 600 matched pixel for pixel with alternating fields enabled and disabled.

The playground ran in Chrome on NVIDIA Blackwell with WebGPU and a forced WebGL2 check. Captures covered all six quality presets, reduced motion and a moving replay. The real game checks used keyboard input on desktop and a portrait browser viewport. The latter checks layout only.

Five-second samples on High at 1280 × 800 used a 30 fps cap. The quiet replay used `t=10`. The busy replay added `combo=8&event=perfect&locks=4&eventAge=1`. Frame intervals include the cap and browser scheduling.

| Frame interval | Earlier median | Revised median | Earlier p95 | Revised p95 |
| --- | ---: | ---: | ---: | ---: |
| Quiet passage | 34.3 ms | 34.4 ms | 38.5 ms | 38.0 ms |
| Eight links and perfect clear | 34.5 ms | 34.3 ms | 36.5 ms | 38.0 ms |

## The travelling crystal gallery · 21 November 2026

At rest, the old temple held the eye between the same two columns. The palette drifted and the shadows turned, but the player only travelled down the hall on a four-line clear. At normal board size the heart was a small pink disc with bright patches. The other lights were soft dots, and large pearls often took most of their shape from green outlines. An ordinary lock and a hard drop produced much the same flower. Single, double and triple clears shared a shell whose density was difficult to read in peripheral vision.

The pearl lattice, the shafts cast by the jewel, the placement of the heart beside the well and the way a chain unfolds the mirrors were worth keeping. The revised scene moves the eye down the lattice's open diagonal. A quiet passage takes 84 seconds and eases past each opening. A four-line dive adds one period of travel. The six-colour wheel follows its own 100-second rhythm and level changes, so returning to the same column brings different light. Reduced motion holds the passage where it is.

![Kaleidosonic at ten seconds before and after the revision](kaleidosonic-captures/gallery-comparison-2026-11.jpg)

The heart has twelve planar faces. The shader finds the entry and exit faces of each ray, then uses the adjoining pentagons to lay a table and five sloping cuts into the visible face. Their ruby, champagne and violet reflections stay visible inside the pink corona. The same facet axes cast the shafts. Curved banks of cool and rose light give the pearls volume. Two families of wire cross their lacquer, and points of light run along their braided strings. Smaller lanterns have a shaded crescent, a slanted arc and an orbiting spark. Their casts and reflections share their glass colour. In the distance, cooler air separates the receding arches from the deep magenta haze.

![Four of the six moods rendered through the same lens](kaleidosonic-captures/gallery-moods-2026-11.jpg)

| Gameplay cue | What appears |
| --- | --- |
| Lock and hard drop | A piece-coloured flower with a petal count set by the piece, or a pair of tapering impact trails whose length follows the drop distance. Both originate beside the player's board. |
| Single, double and triple | A halo, a two-lobed figure and a trefoil around the crystal. Their colour comes from the cleared cells. |
| Four lines and cascades | A four-lobed figure accompanies the dive. Later cascade waves add five-lobed figures to the chord already ringing. |
| Twist | A winding three-armed figure and a full camera turn on a clear. A zero-line twist gives a smaller figure with a brief rocking motion. The figure also works with the camera still. |
| Combo and release | The lens opens in stages at 2, 5 and 8. Breaking a chain draws a sixfold figure back into the heart as the mirrors let go. |
| Back-to-back | A delayed, curling answer to the clear. Two interrupted rings turn in opposite directions while the drone is held. |
| Perfect clear | A twelvefold figure repeats through the aligned mirrors. The passage slows and the crown holds. A late perfect-clear notification crowns the existing chord. |
| Level change and game over | A sevenfold figure announces the incoming palette. At game over, the petals close around a smaller ember and the far haze settles into blue-violet. |

![Gameplay figures captured separately at fixed event ages](kaleidosonic-captures/gallery-events-2026-11.jpg)

The standard solo well has rose-quartz walls and a dark plum ledger. The seven tested piece colours keep their identities, with stronger face highlights and edge shading. The scene measures the card and HUD to keep the strongest light outside them. The picker icon uses a square render of the actual rose-cut heart.

![The solo board during a keyboard hard drop and a staged major event](kaleidosonic-captures/gallery-game-2026-11.jpg)

The new details fit inside the existing temple pass and reuse its bounded strike and harmonic tables. The facet intersection and the lantern engraving run inside small regions around their lights. The light map is reused during quiet travel and as a refold spring settles below its precision. On Minimal and Low, the last few steps of a ray fade distant wire into the fog so it can end softly within its existing budget. The WGSL and GLSL checks cover Minimal, High and Extreme, including the existing 64 KiB shader-stage limit. The visual checks use fixed-time playground frames and the real single-player board.

At 1120 × 700 on NVIDIA Blackwell WebGPU, High held a median frame interval of 33.3 ms at a 30 fps cap. The 95th percentile was 33.7 ms at rest and 34.2 ms with an eight-link chain, four locks and a Clean canvas replay. The busy capture had one 64.5 ms frame. These are five-second, fixed-scene measurements. Keyboard input in the live board independently confirmed the lock and hard-drop routing. Forced WebGL2, a 390 × 844 portrait viewport, reduced motion and all event variants were also captured.

## Original rebuild

The owner asked for a total visual overhaul of Singing Bowl ("this theme just feels like a
demo"), built on three r186 and made a trippy, psychedelic visual masterpiece with amazing
lock-piece and combo effects, researched, unique, and renamed to fit its new style, starting from
`main` (850460d0). He named the rebuilt themes he likes as the bar: Ice Temple, Neon Dusk, Neon
District, Fall, Sakura Twilight, Forest, Himalayan Peak, Golden Forest and High Coast.

Singing Bowl (a classic `WebGLRenderer` scene of instanced recursive cube trees, a mirror floor and
rainbow hue-cycling) is retired: its id, folder, container, CSS, icon, song file and track key are
gone, `singing-bowl` is an alias of `kaleidosonic` in `RETIRED_THEME_IDS`, `SingingBowl` of
`Kaleidosonic` in `RETIRED_TRACK_KEYS`, and the frozen V2 save table keeps the old id. The new theme
takes its registry position, group (`meditation`), Odyssey orb 56 (chapter 7's finale, renamed from
"Recursive Infinity" to "Indra's Net", its two descriptions rewritten) and its placeholder song (renamed only: a
placeholder must stay a byte copy of `blood-moon.mp3`).

To look at it: `npm run dev`, then `/playground.html?effect=kaleidosonic&t=10&board=1`
(`mood=0..5` holds a mood; `combo=<n>` holds a chain; `event=lock|drop|clear|quad|twist|perfect|levelUp|release|over`
with `eventAge`, `u`, `row`, `piece`, `lines`; `icon=1` the icon's lens). In the game:
`/?unlockAll=1&skipIntro=1`.

**2026-11-12:** the temple is now the strung net (see *The strung net* below): the sections up to
it are brought in line with it; the performance and light passes are kept as they were written,
and where they speak of floors, vaults or seven to eleven folds they describe the stone before it.
The captures at the end are of that earlier stone too, until the net has been captured on a GPU.

## The idea

Research (psychedelic visual phenomenology and art, cymatics, real-time fractal rendering) gave
three things the theme is built from:

- **Psychedelic imagery** reads through a few renderable properties: Klüver's form constants
  (tunnels, lattices, cobwebs, spirals), fractal self-similarity, kaleidoscopic symmetry, slowly
  breathing and flowing surfaces, and saturated complementary colours on black — the 1960s
  black-light poster.
- **Cymatics** (sound made visible as standing waves: Chladni plates, Faraday waves) was the one
  motif the fleet's research round had reserved for this slot, and "sound made visible" is on the
  catalogue's list of unclaimed event grammars. A struck singing bowl rings; here every piece is a
  struck note.
- **Indra's net** is the temple: an endless lattice of pearls strung on threads, in which every
  pearl holds the whole net again and a jewel hangs in every cell. Folding space into the
  lattice's cell and turning the cell inside out in a sphere round its knot, again and again,
  draws exactly that. It ties the meditation heritage, the psychedelic and the orb's old name
  ("Recursive Infinity") together, and gives the orb its new one ("Indra's Net"); it is exactly
  periodic (so a dive can fly one period and land on the same view), and it is cheap enough to
  march in real time. Other folded fields were prototyped beside it and dropped (blobby, blocky,
  noisy or too busy).

## The picture

The eye floats in the open middle of a hall of the temple, looking diagonally across the lattice
(never down a nave: Ice Temple owns that). A pearl hangs on every knot, a thread runs along every
line between two knots, and round every knot the whole net is drawn again, small and bent:
smaller pearls strung along each thread, arcs of thread looping from pearl to pearl, each arc
strung with pearls of its own. The strings stand as pillars and lie as beams on every side, and
the halls recede between them into the mood's own darkness. The **core** — a faceted gem (twelve
icosahedral facets lit from within in the mood's colours, sparkling edges) inside a turning
twelve-lobed lotus corona with sound rings — hangs in the open air left of the card (above it on a
phone). Its image hangs in the same place in every cell, so the halls recede through glowing
**jewels** that light their own halls and twinkle.

Lit as under black light: near-black pearl stone, fluorescent rims, and **veins** — concentric
nodal rings of the nearest source's standing wave cut by the stone (rings on the pearls, dashes
along the threads), broken into twelve petals — in three neon colours per mood, one per level of
the net. Every knot's pearl carries its own **nodal figure** (circles round each string's hole
crossed by twelve meridians), and beads of light run along every thread from its knot.

## Moods: palette by clock and level

Six moods, hue-ordered by the core: rose mandala, violet hum, azure bell, teal chime, jade drone,
amber gong. Each has its own darkness (plum, indigo, navy, teal-black, green-black, umber), its
core colour and three neons that vibrate against it. **The moods turn with the clock by
themselves** — wheel = clock / 100 s + (level − 1), resting 15 % of each step on the mood's own
palette — and a level-up steps the wheel forward from wherever the last turn was heading; a new
run keeps the place. The neon change crosses the stone region by region, never as a straight mix
of two complements (which would go grey).

## What gameplay does

| Event | The temple |
|---|---|
| Lock | A struck note in the open air of the hall beside the card, where the piece's column and row point: a lotus of light blooms and closes at the struck point, the pearls and threads round it flood with the piece's colour, a wavefront crosses them, concentric ripples ring on at the piece's own wavelength (the I rings highest, the O lowest), and every jewel the front passes rings in its colour |
| Hard drop | The same, stronger and faster, and the eye kicks back and returns |
| Line clear | A harmonic: a shell of light leaves the core, nodal rings bloom round it (more lines, more shells), the whole temple resonates, jewels ring as the front passes, and the net refolds (its inversion springs to the next strength: the strung pearls slide along their threads, the arcs swell or tighten) |
| Chain | The trance: the temple grows finer (the net is drawn up to two levels deeper: smaller pearls bud along every arc), veins brighten and flow faster, and the lens folds into a kaleidoscope — a mirror at 2, six sectors at 5, twelve at 8 (alternate sectors take the mood's other colour) — the core's images becoming a crown of jewels round the card; a broken chain lets the mirrors go |
| Four lines | The dive: the temple streams past as the eye flies one diagonal lattice period down its free lane, the lens breathing wider, and lands on exactly the view it left |
| T-spin | The kaleidoscope turns: the eye rolls a full turn |
| Back-to-back | A drone: nodal rings pulse steadily round the core |
| Perfect clear | Every mirror aligns into one still mandala and the pearls' figures flare |
| Level up | The mood wheel steps on (with a flare of the core) |
| Game over | The light sinks and the rings flow back into the core; a new run raises it |

Reduced motion: no roll, no dive flight (the resonance alone), no kick, no turn, a slower drift;
switched on mid-flight, it stops a dive, roll, kick or turn where it is.

A meditation click's clear (a screen point, no board) sounds its harmonic and refolds the temple
without a flash or a dive. Flashes come at most one per 0.34 s. With several boards side by side
(local multiplayer) the core hangs above the cards and each lock strikes from the strip under its
own player's card.

## How it is made

- **One full-screen material** (`kaleidosonic-temple.js`): every view ray is folded through the
  kaleidoscope (`ksLensFold`, three continuous stages about the core's live bearing), then marched
  through the strung net (`createTempleField`: fold into the cell, read the reach to the knot's
  pearl and threads, invert, repeat; a fractional count of inversions grows the next level out of
  the one before, so the trance draws the temple finer without a pop), each ray starting where a
  small scout pass found its block of pixels still in open air (see *Performance pass*). Shading,
  veins, strikes, harmonics, jewels (a walk, cell by cell, through the cells the ray crosses), the
  gem (an analytic ray–sphere hit with facets snapped to the icosahedron's axes) and the fog all
  happen in that one pass.
- **The world** (`kaleidosonic-world.js`) owns the uniform bag, the eye's rig, the core's place
  (searched for open air with a long free view at the hero anchor), strike targeting (a CPU march
  of the same field from the rest eye: `templeDistance`, the shader's arithmetic line for line),
  the mood wheel, the refold spring, the trance, the folds, the dive and every event slot. Phases
  whose rate gameplay changes (the veins' flow, the core's pulse) are integrated and wrapped;
  strikes' and harmonics' ages are written each frame, so the shader never compares against a
  clock.
- **Post** (`kaleidosonic-post.js`): calm zones over cards and HUD, a hue-preserving max-channel
  bloom, a chromatic fringe that only the resonance and the dive bring out, a hue-preserving filmic
  and a grade that adds nothing to the blacks.
- Adapter, director and composition are High Coast's, renamed (lifecycle, one WebGL2 recovery,
  session state across rebuilds, the clock and level surviving a rebuild in place).

## Quality tiers

| Tier | March steps | Inversions (most) | Strikes | Jewel cells | Veins | Light map | Beams | Jewel beams (shadowed) | Mirrored jewels |
|---|---|---|---|---|---|---|---|---|---|
| Minimal | 34 | 3 | 6 | 5 | 0.5 | 96² | 6 | — | — |
| Low | 46 | 4 | 8 | 6 | 0.62 | 128² | 6 | 1 cell (1) | 1 cell |
| Medium | 66 | 5 | 10 | 8 | 0.85 | 192² | 12 | 2 cells (2) | 1 cell |
| High | 96 | 5 | 12 | 10 | 1 | 256² | 12 | 3 cells (2) | 2 cells |
| Ultra | 120 | 5 | 12 | 10 | 1 | 320² | 12 | 4 cells (3) | 2 cells |
| Extreme | 150 | 5 | 12 | 12 | 1 | 384² | 12 | 5 cells (3) | 3 cells |

The net is drawn through three inversions at rest and five at the deepest trance; a tier's count is
the most it draws (Minimal keeps the rest shape through a chain, Low grows one level).

Bloom from Medium up; the chromatic fringe from Medium up; beam spots on the stone from Medium up.
Every tier keeps every feature and every event. (Until the light pass, Ultra and Extreme had a
12- and 18-step soft shadow toward the core; the light map now shadows the stone on every tier.)

## Decisions and traps

- **A near-miss aura** (glow summed along the march) saturates inside a dense fractal — every ray
  runs close to stone — and veiled the whole frame in the mood's colour. Removed.
- **An additive shadow lift in the grade** (`+ (0.006, 0.002, 0.012)` linear) turned every black
  into plum haze after sRGB encoding. The grade now only scales.
- **Luminous fog** (bright far air) gave depth but made the frame milky; the black-light look came
  from near-black stone, each mood's own dark fog and bright, narrow neon.
- **The kaleidoscope's fold centre** must follow the core's LIVE bearing (the eye drifts): folded
  about its rest bearing the core was doubled into a close pair.
- **Sector colours round an odd ring** (six half-sectors in three pairs) flip at `atan`'s branch
  cut and drew a seam; only the twelve-sector stage alternates colour.
- **A strike's shell drawn in the air** read as a soap bubble and stacked into a wash; only a
  hair-thin, short-lived rim stays in the air, the light lives on the stone.
- **A Faraday quasipattern** seen far off its centre on a vault reads as scribbles; the floors carry
  a circular plate's Chladni figure per source instead. (The floors and vaults went with the strung
  net: each pearl carries its own nodal figure now.)
- **Strikes over a tier's cap** must drop the oldest, not the newest (found by the test agent).
- **A lock's flare lit the stone**: the core's light carried every event's flare, so each lock
  pulsed the whole temple. The flare now brightens only the core's corona and gem; the stone keeps
  to the pulse, and a lock's light stays where it struck.
- **The mirror ran down the frame with a kept side** (left or right, from the core's live
  bearing): a T-spin's roll (or the phone's centred core drifting) carried the core across the
  lens's axis and cut the whole frame over to the other half. Freezing the side lost the core from
  the frame instead. The mirror's line now runs square to the core's bearing, so the core's half is
  always the kept one and the mirror turns with a roll, continuously.
- **Phase wraps** must close a whole number of periods of every multiple a shader takes of the
  phase: `TAU · 64` did not for `× 0.15` and `× 0.7` (a jump every few minutes). `TAU · 80` does,
  and a test reads the multiples from the shader source.
- **Derivatives inside a branch** (`fwidth` under `If(onGem)`) are undefined on non-uniform control
  flow; the gem's facet edge width is worked out from the pixel's angle instead. Every `atan(y, x)`
  takes a hair on `x` (`atan(0, 0)` is undefined in GLSL and WGSL).

## Verification

- **Real GPU, playground** (RTX 3070, WebGPU, High, 1600 × 852): about 5 ms a frame. Every
  final capture below was taken on the final code; the console carries only the harness's own
  two lines (Vite's blocked HMR socket, Electron's CSP notice) — no WebGPU validation message.
- **Real game** (the dev server, the real menus and board, WebGPU, High): 130 fps at rest and 131
  through a four-line dive (the frame cap), no dropped frames; locks, hard drops, clears, a chain
  to the mirror, a four-line dive, game over, a level-up and a rebuild in place to Medium, then a
  clean exit to another theme; console clean.
- **Clock-only drift in the real game** (no clears, level 1): wheel place 0.11 at 11 s, 0.60 at
  60 s, 1.12 at 112 s, 1.61 at 161 s, 2.10 at 210 s, 2.62 at 262 s, 3.11 at 311 s, 3.60 at
  360 s — rose → violet → azure → teal → jade with no level change (`clock-ingame.jpg`).
- **WebGL2 backend** (`forceWebGL=1`): the same picture, chain and roll included; both backends'
  shaders also build in Node with no warnings at every tier.
- **AMD integrated GPU** (`force_low_power_gpu`, High): 35–46 ms a frame; Low and Minimal were
  trimmed after that reading. Not a perf reference (the dedicated GPU is).
- **Phone validator** (`scripts/lib/mobile-webgl2-validation.mjs`): passes at Low and Minimal.
- **Unit tests**: 257 in seven `tests/unit/kaleidosonic-*.test.js` files — the world's
  choreography without a renderer (strikes, harmonics, the kaleidoscope's stages, the dive's
  seamless landing, the roll turning the mirror continuously, reduced motion stopping motion in
  flight, meditation clicks, the flash gap, the core-only lock flare, phase wraps closing whole
  periods of every multiple the shader takes, multiplayer placement, clock-only mood drift,
  determinism, session round-trips), the director, the composition, the core, the shaders' build
  and the rename's save migration. The full suite: 883 of 892 files pass; of the nine red, seven
  are timeouts and bake-time budgets on a loaded machine (all seven pass run alone), the other two
  the TTS recorder's environment and a locale's thousands separator — none touches this theme.
- **Static gates**: palette, typecheck, ts-ratchet, lint ratchet (610 < 807), architecture fitness,
  theme lifecycle, dependency boundaries, perf budgets, release gates, the production build with
  the boot-closure guard, the IP-string gate and the Pages artifact check all pass.

## Performance pass (2026-10-19)

Kaleidosonic was the fleet's heaviest GPU theme (63–79 % GPU busy at the 120 fps cap where the
others sat near 35 %), and Extreme felt heavier than its neighbours on a laptop RTX 3070. Every
change below keeps the picture: the same frames, to sub-pixel placement of the hairline veins.

| Change | What it removes | Frame |
|---|---|---|
| The soft shadow read its field value twice per step without `.toVar()`, and the generated WGSL called the whole fractal **twice** per step | 18 of 36 shadow field calls a pixel (Ultra, Extreme) | identical |
| The march's field returns the distance only; the orbit trap is read once, at the hit (`createTempleTrap`) | the trap's mins in every march step | identical |
| The lattice fold `fract(p/2 + 1/2)·2 − 1` as `p − 2·floor(p/2 + 1/2)`; the per-fold branches replaced by a fixed loop of the rest folds plus the trance's whole folds | about a third of each fold's ops | identical |
| `foldSplit`: whole folds and the next fold's weight, written by the world; a weight within 0.004 of 0 or 1 snaps | the extra fold the field ran at rest (weighted by 0), and after every chain (the trance's exponential release left a weight of 1e-5) | identical |
| The jewel walk stops once a cell is entered more than half a cell's diagonal beyond the stone | a pixel that meets stone walks 4.4 of Extreme's 12 cells | identical |
| **The scout** (cone marching): a pass at 1/16 of the pixels marches one ray per 4 × 4 block while a cone holding the whole block is clear of stone; each pixel's march starts there, with the scout's step count | about 70 % of the march's steps (51 → 18 a pixel, scout included) | sub-pixel |

**The scout's details.** The cone's radius is the block's farthest pixel centre (2.1 px), the hit
threshold (1.1) and a pixel of margin, in pixel footprints at the ray's distance; the
kaleidoscope's folds never move two rays further apart, so the block stays inside it after the
lens. It stores the last distance at which the block was clear, as a 1/64 grid value and its
remainder (each exact in a half float), and the steps taken to get there. The start must not be
rounded: a start pulled back by 0.2 % made 40 % of the pixels take one step more, which
darkened the stone's step-count occlusion by 0.7 % on average; stored exactly, the occlusion
moves by 0.003 with no bias. A block whose cone reaches the fog marches no further. A target that
holds zeros (its pipeline still compiling) starts every march at the eye: slower, never wrong.

**Measured.** No GPU was reachable from the session that made it, so the timings are SwiftShader
(the CPU WebGPU rasteriser) at 640 × 360, which overweights the shading's transcendentals
relative to the field's arithmetic: real GPUs should gain more. Before → after, frame p50:

| Scenario | Extreme | High |
|---|---|---|
| rest | 583 → 310 ms | 427 → 265 ms |
| deep chain (kaleidoscope open) | 628 → 353 ms | 475 → 277 ms |
| lock strike | 564 → 344 ms | 480 → 291 ms |
| clear (harmonic) | 561 → 321 ms | — |
| perfect clear | 568 → 336 ms | — |
| four-line dive | 617 → 324 ms | — |
| board and HUD, chain of 3 | 585 → 288 ms | — |

Field calls per pixel at Extreme, from a CPU replica of the march (1080p, rest): about 89 before
(51 march, 4 normal, 1 occlusion, 33 shadow), about 41 after (16 march, 2 scout, 4 normal, 1
occlusion, 1 trap, 17 shadow), each with about a third fewer ops.

**Visual checks.** Pixel diffs of seven scenarios (mean |Δ| 1.5–4 of 255, unbiased: mean
brightness within 0.1 of 255); camera-drift sequences with the scout on and off at rest and with
the kaleidoscope open (frame-to-frame change identical, 0.946 against 0.947; no energy at the
blocks' edges); WebGL2; Minimal, Low, High and Extreme; 637 × 359 and 390 × 844. The shader gate
now counts the field calls of every march site, at Extreme too.

**Kept as they were.** Shadows by one fold fewer (mean change nil, but up to 0.06 of the core's
light at a few pixels near the core), a step relaxation above 0.9 or a shorter Extreme budget (the
occlusion reads the step count, so both change the stone's shading), and a lower Extreme pixel
ratio (a softer fractal).

**Verify on a real GPU.** `npm run build && npm run preview`, then
`/playground.html?effect=kaleidosonic&quality=Extreme&profile=1&trackTimestamp=1` against the
same with `&scout=0`, reading `window.__PLAYGROUND__.profile.snapshot().gpuMs` after
`profile.reset()`. In the game, `?kaleidosonicScout=0` is the same A/B.

## The light pass (2026-10-21)

The owner asked for better visuals, effects, atmosphere and graphics. The temple read as dark
stone covered evenly in thin neon lines: the air was flat, the core a small flower that lit
nothing round it, the pearls matte, and the vaults a web of wire. This pass gives it light that
travels.

![Before and after](kaleidosonic-captures/light-before-after.jpg)
*Before (left) and after (right), the same frames: `t=10&board=1&mood=0` and `t=14&mood=3`.*

**What changed.**

- **The gem throws beams.** Each of the core's twelve facets throws a narrow beam (light halves
  8° off its axis), and the gem turns slowly about the vertical (faster in a trance, slowly under
  reduced motion), so shafts of the mood's light sweep the halls. Every jewel is the core's image,
  so every hall has its own small turning star of beams.
- **The light map.** A small octahedral map holds, for every direction from the jewels' place in
  the lattice, the distance to the first stone (`kaleidosonic-light.js`). The temple is periodic,
  so one map shadows the core and every jewel. It is marched again only when the temple's shape
  or the core's place changes (a refold, the trance's folds, a resize), and until it has really
  been drawn (three skips draws whose pipelines are still building) the shaders take every point
  as lit. The stone now has shadows from the core and the nearest jewel on every tier, and the
  pillars cut the beams.
- **Beams in closed form.** Seen from a light, the points of a view ray sweep one arc of
  directions, so a beam's light along the ray is a Gaussian in that arc's angle, integrated with
  erf between the ray's ends: no samples, no noise, at any sharpness. Each beam is shadowed by one
  map lookup where it crosses the ray. A dim even glow round each light (also closed form) sits
  under the beams. The core's beams are always shadowed; the jewels' in the first cells.
- **Nacre.** The pearls keep a soft lustre toward each light, mirror the core and the nearest
  jewels (a short walk of the reflected ray through the lattice), and all of it is tinted by a thin
  film whose thickness changes pearl by pearl (from the orbit trap) and drifts with the breath:
  every bead an oil-slick of the mood's light. The face-on reflectance is a real 4%.
- **Quieter stone.** The veins' glow away from every light fell from 0.3 to 0.17 and the floor
  figure's reach from 1.1 to 0.6 units, so the veins glow where a light, a beam or an event
  excites them (beams make them fluoresce), and the vaults are no longer a uniform web.
- **Events.** A lock's strike flashes in the mist round the struck point (closed form, the strikes
  gathered and capped softly, so several hard drops never wash the frame white). A clear's
  resonance makes the beams blaze; a lock does not (its light stays where it struck). The dive
  lets the core's own shadows go while it carries the core off its jewel and holds them again as
  it lands. While the twelve-sector kaleidoscope is open the air takes 30% less light, so the
  mirrored cores' rays keep dark between them.

![The six moods](kaleidosonic-captures/light-moods.jpg)
*`t=10&board=1&mood=0…5`: rose mandala, violet hum, azure bell; teal chime, jade drone, amber gong.*

![The kaleidoscope](kaleidosonic-captures/light-kaleidoscope.jpg)
*`combo=2` (the mirror), `combo=5&mood=2` (six sectors), `combo=8&mood=4` (twelve: a wheel of
radiant cores), a perfect clear (`event=perfect&eventAge=2.0&mood=5`).*

![Gameplay events](kaleidosonic-captures/light-events.jpg)
*An O locks left of the card (`event=lock&u=0.15&row=14&piece=O`, 0.2 s and 0.6 s: the strike's
star in the mist, then the stone flooding gold); a hard drop right of the HUD
(`event=drop&u=0.85&mood=2`); a three-line clear; a four-line dive at 1 s; game over 4 s on.*

![In the real game](kaleidosonic-captures/light-ingame.jpg)
*The real game, WebGPU, High: rest, six seconds later (the beams have turned), hard drops striking
beside the card and beyond the stats panel, and a stack later in the run.*

**Decisions and traps.**

- **The air veiled the frame.** Two causes, each a few thousandths of linear light, plain after
  sRGB: the air's light fell off as `exp(−r / reach)`, whose tail reached every pixel, and a beam
  pointing at the eye lit the first stretch of every view ray (a veil each time the turning gem
  swept one past the lens). The air's light now falls off as a Gaussian, and the first 0.45 units
  in front of the lens are clear, as the fog's first half unit is. Bloom was not the cause (an
  A/B with bloom off showed the same veil).
- **Shafts need something to cut.** Lit only isotropically, the air round the core was a smooth
  ball: the core hangs in open air, so the pearls round it cast their shadows away from the eye.
  The gem's beams are what make shafts; the light map cuts them.
- **Sampled shafts dithered.** Eight equi-angular samples along the ray either hit or missed an
  8° beam, a fine dither over every shaft. The closed form has no samples.
- **One beam end is not enough.** Integrating only the end of each beam that faces the ray's range
  drew a straight seam where the choice flipped; both ends are integrated.
- **The pearls went flat.** Replacing the old broad highlight with a sharp, Fresnel-weighted
  reflection left the beads with nothing face-on; the broad lustre is back under the reflections.
  A face-on reflectance of 14% lifted every dark stone; it is 4%. The lustre and the reflections
  are occluded as the old highlight was (by the full occlusion, not a share of it), or the
  fractal's deep crevices glow.
- **Cost.** The beam maths, not its texture reads, was the cost (about 3.5 ms of 4.3 ms on an
  integrated GPU at Low). Skipping beams that cannot come near a ray before any erf, a polynomial
  erf, six beams instead of twelve and no beam spots on the stone on Minimal and Low, and analytic
  glows instead of sampled ones brought it down. Extreme gained nothing in cost: the light map
  replaced its 18-step shadow march.
- **The flat vault catches the core.** With gloss the vaults reflect the core's lustre, so a lit
  vault's straight edge against a void shows above the core in some views. It is geometry, kept.

**Cost.** Median GPU time per frame from timestamp queries in the playground (a shown window
placed off-screen: a hidden Electron window reports bogus timestamps), the original against this
pass:

| | Minimal | Low | High | Extreme |
|---|---|---|---|---|
| Integrated GPU (laptop), 1600 × 900 | 26.4 → 30.7 ms | 34.0 → 39.2 ms | 50.4 → 63.6 ms | — |
| RTX 5080 Laptop, 2560 × 1600 | — | 1.57 → 1.97 ms | 2.69 → 3.60 ms | 4.52 → 4.65 ms |

In the real game at High on the RTX 5080 Laptop: about 175 fps (the window uncapped off-screen).
The temple's fragment shader is 56 KB of WGSL at High and Extreme, under the gate's 64 KB.

**Verification.** Playground on WebGPU at every tier, the WebGL2 backend (`forceWebGL=1`, the
nested beam loop included, on ANGLE's D3D11 path), 430 × 900 portrait, and the real game (menus,
board, HUD, hard drops, game over); consoles clean apart from Electron's own notices. Unit tests:
the light map's retry while three skips its draw and its never clearing, its redraw only on a
refold or a moved core, the core's shadows through a dive, the gem's turn (trance, reduced
motion, carried through a rebuild), clears blazing the beams and locks not, the beam axes; the
shader gate builds the light map on both backends, counts one field call in it, and pins the beams
as loops. All 7 Kaleidosonic test files pass (280 tests); typecheck, the lint ratchet (at
baseline), dependency boundaries, perf budgets and the production build pass. The full suite's
four red files (game-over modal, Odyssey briefing, records view, TTS recorder) fail the same way
on `main`.

## The strung net (2026-11-12)

The temple's stone is rebuilt as Indra's net taken at its word: pearls strung on threads, and the
whole net drawn again round every knot. The floors, vaults and sheets of the earlier stone are
gone; the halls are now open on every side between strings of pearls. This section is the field's
design: what it is, why its distance never oversteps, what colours it, and how gameplay plays it.

The session that built it had no GPU: it was judged by CPU renders of the field's CPU twin (the
same arithmetic, simple light), and the shaders are checked by building them and running the
built field in JavaScript against that twin. It was then seen on a GPU the same day (*Seen on a
GPU* below, with one fix). The captures in *Captures* further down are still of the earlier
stone; [strung-net.jpg](kaleidosonic-captures/strung-net.jpg) is the net.

### What it is

- **The net.** Knots stand two units apart on every axis. A pearl of radius 0.45 sits on every
  knot and a thread of radius 0.03 runs along every lattice line between two knots (`NET` in
  `kaleidosonic-core.js`). A point finds its place in the net by folding: each coordinate becomes
  its distance to the nearest lattice plane, `|x − 2·floor(x/2 + 1/2)|`. That is a mirror in every
  face of the cell, continuous everywhere, and it lands the point in one corner cell with its knot
  at the origin. There the squared distance to the nearest thread is the least sum of two of the
  squared coordinates, and to the knot the sum of all three, so the **reach** to the net is
  `min(√(least pair) − 0.03, √(all three) − 0.45)`.
- **The net in every knot.** An inversion in the sphere of radius √s round the knot,
  `p → s·p / |p|²`, turns the cell inside out: what lies near the knot is thrown far out across
  the lattice, so the space round every knot holds a small, bent image of the whole net beyond
  it. A pearl stays a sphere through an inversion and a straight thread becomes an arc through
  the knot. Folding the thrown point finds its place in the net again, and the next inversion
  draws the net into that image in turn.
- **The temple** is every point whose walk (fold, invert, fold, invert, …) ever lands in a pearl
  or a thread: the net itself (level 0), its image round each knot (level 1), the images' images.
  Three inversions at rest, five at the deepest trance.
- **What that looks like.** Along every thread a string of ever smaller pearls runs from the knot
  toward the middle of the thread (the next knot's pearl seen through one, two, three
  inversions), and arcs of thread loop from pearl to pearl, strung with pearls of their own.
  Everything the walk draws lies within s / 2 of a lattice line, so the middle of every hall is
  open air: the eye, the core and its jewels hang there.
- **Why the pearl is 0.45.** Round a knot the images crowd without end, each level finer; the
  knot's own pearl covers them. What still shows beyond its surface is at least 0.45² / s (about
  a sixth) the size of what made it, so two levels down the finest thread on show is still about
  a pixel wide at 1080p instead of a fuzz. A smaller pearl (0.36 was tried) shows more lace and
  reads as foam at full size. It must also stay under sMin / √3 = 0.60, or its own image would
  turn inside out and fill the hall.
- **A mirror, not a wrap.** The earlier field wrapped each coordinate into its cell; this one
  mirrors it. The walk is then continuous across every cell face whatever is strung in the cell,
  and one corner of the cell describes all of it.

### The distance, and why it never oversteps

Folds keep lengths and an inversion scales them by s / r² round a point at radius r. So a level's
reach, times every *shrink* (r² / s) on the way to it, is the distance to that level's stone to
first order, and the nearest level wins:

```
distance = min over levels of  reach · shrink / (1 + ease · |reach|),      ease = 2.5
```

The division is the safety, and it is not a constant factor. First order is right at the stone
and too generous away from it, because an inversion shrinks what lies farther from its centre
more: a ball of radius D round a point that lands at radius R comes from a ball of radius
D · shrink / (1 + D / R), not D · shrink. Easing the reach as D / (1 + ease · D) keeps slope 1 at
the stone (the march converges on it in a few steps and the normals are true) and holds the field
back in the open (never more than shrink / ease).

Why ease = 2.5 is enough. A field that is negative inside the stone and whose slope is nowhere
above 1 can never be more than the distance to the stone. A level's slope is at most

```
1 / (1 + ease·D)²  +  D / (1 + ease·D) · |∇shrink|
```

(the first term because the reach changes by at most 1 / shrink per unit walked), which is at most
1 whenever `|∇shrink| ≤ ease · (2 + ease·D) / (1 + ease·D)`: between ease, far from the net, and
2 · ease at it. Through one inversion `|∇shrink| = 2 / R`. Where R ≥ 0.8 that is at most 2.5.
Where R < 0.8 the point has landed in the cell round the origin within 0.8 of its knot, whose
pearl is then at most R − 0.45 away, so the bound is at least 3.8, and 2 / R stays under it down
to R = 0.52; the walk never lands nearer than sMin / √3 = 0.60. So one inversion is proven.
Deeper levels add the earlier inversions' share to `|∇shrink|`; those are measured:

| s | steepest slope anywhere | steepest more than 0.05 from the stone |
|---|---|---|
| 1.04 (sMin) | 1.000 | 0.79 |
| 1.15 (rest) | 1.000 | 0.86 |
| 1.25 | 1.000 | 0.89 |
| 1.31 (a chain's climb) | 1.000 | 0.88 |
| 1.36 (sMax) | 1.000 | 0.90 |
| 1.45 (beyond what the world asks) | 1.000 | 0.90 |

(600 000 points for each of three, four and a half and five inversions, half of them placed deep
in the images by walking back out from a chosen place in the cell; the slope by central
differences. With ease = 2 the slope reached 1.03 at s = 1.32 and 1.08 at 1.42; with 2.25 it held
to 1.36.)

`tests/unit/kaleidosonic-core.test.js` keeps both halves of the claim: 36 800 point pairs across
every refold, both bounds and four fold counts (no pair's values differ by more than the distance
between the points), and a brute-force search of the ball the field promises is empty, along
forty rays in 200 even steps, at more than 700 points (no stone found). The search owes nothing
to the field's own word.

**Growing a level in.** A fractional count of inversions runs the whole ones and then eases the
next level's stone in by the fraction: `mix(d, min(d, next), weight)`. A level only ever adds
stone to the one before (the temple is the union of its levels), so the new pearls swell out of
the surface they are strung on as the trance deepens, and nothing pops or dissolves. The colour
signal eases with them: the growing level takes a point over by the same weight, so the stone a
pearl swells out of turns to the pearl's colours as it swells, not at once.

### What colours it

`createTempleTrap` (and `templeTrap`, its CPU twin) reads, once per pixel at the hit, which level's
pearl or thread the point belongs to (the nearest level), and where on it the point lies in that
level's own cell:

| Signal | What it is | What the shading does with it |
|---|---|---|
| part | 1 on a pearl, 0 on a thread, easing across the join | threads take the beads of light; a thread glows in the neon before its pearl's |
| depth | how many inversions down the piece is | one of the mood's three neons per level; the pearl's two poles and its film turn from level to level; the net's own pearls (depth 0) carry the nodal figure |
| along | the place along the string, knot (0) to mid-thread (1); on a pearl, 0.45 × the cosine of the angle from the nearest string's hole | beads of light run along it; the film's thickness and the pearl's poles turn with it, so every pearl is ringed round its strings' holes |
| turn | the angle round the string (0 to a quarter turn: the cell's mirrors repeat it) | the twelve meridians of a pearl's figure |

Because the signal is read in the level's own cell, every image of a pearl or a thread is
coloured in its own measure, bent as it is bent: a ring round a string's hole is still a ring.

- **Pearls.** The nacre is as it was (lustre, the core and the nearest jewels mirrored, a thin
  film), now on large smooth spheres, with the film's thickness turning round each pearl from its
  strings' holes. The great pearls, one on every knot, carry their own nodal figure: circles round
  each string's hole crossed by twelve meridians, flowing with the breath and brightest near the
  pearl's source (the figure the floors used to carry; it fades where a pearl is too small on
  screen to hold it). The smaller pearls strung between the knots keep the source's rings.
- **Threads.** The resonant light: beads of light running along every string from its knot (five
  between a knot and the middle of its thread, inward when the light sinks), in the string's own
  measure, so the arcs of every image carry them smaller. A bead is about 0.68 rad of the
  string's measure to half its light, but never more than 2 px (`BEAD_HALF_PX`): on a thread
  close to the eye a bead its own length is wider than the thread, and filled it as one block of
  flat neon; held to a few pixels it is a thin ring running round the thread. The standing-wave
  veins still cut the stone: rings on the pearls, dashes along the threads.

### How the events play it

| Event | The net |
|---|---|
| Lock | The note is struck in the open air beside the card (the pearls stand about half a unit further off): the lotus blooms there, the strike's light pools in the mist, the pearls and threads round it flood with the piece's colour (the flood now reaches them: falloff 4 per unit², was 10), and the wavefront crosses them |
| Clear | The inversion springs to its next strength (`REFOLDS`: 1.15, 1.25, 1.09, 1.31, 1.12, 1.21, 1.06, 1.28). A weak inversion keeps the strung pearls small and close to their knots with bare thread between; a strong one slides them out along the threads and swells the arcs into lace round every knot. The next knot's pearl sits 0.527 · s along its thread and is 0.118 · s in radius, so a step of 0.2 moves it a tenth of a unit |
| Chain | Climbs toward the strongest shape (1.31) as before, and the trance draws the net up to two levels deeper, each level growing out of the last by the fraction |
| Four lines | The dive flies the same lane. It passes 0.42 from an upright thread at mid-flight: a string of pearls sweeps close by. The lane's clearance is at least 0.13 by the field (about 0.2 true) for every shape, rest and deep |
| Perfect clear, fever | The knot pearls' nodal figures flare (the floors' did) |

### What else moved

- **Tiers** count inversions now (3 / 4 / 5 / 5 / 5 / 5, were 7 to 11 folds).
- **The refold walk** is wider (1.06 to 1.31, was 1.07 to 1.27) and sMax is 1.36 (was 1.32): the
  net answers a refold by sliding and swelling, which needs a longer stroke to read as a new hall.
- **Occlusion.** The field's slope at the stone is 1 where the earlier one's was about a third,
  so the tap along the normal reads an open face as open: a share of 0.42 (`AO_OPEN`) keeps the
  stone as dark as it was tuned (mean occlusion at High 0.117 before, 0.121 after, from a CPU
  replica of the march).
- **The core's place** is found as before (the roomiest point along the hero ray); its clearance
  is at least 0.2 by the field at every shape and depth on every frame tried (16:9, 21:9, 16:10,
  4:3, 1:1, phone).

### Cost

- **Per call**, by operations in the built WGSL: 27 a level (two square roots, two divisions)
  against 10 a fold, so 103 at rest (three inversions) against 73 (seven folds), and 157 against
  93 at the deepest.
- **Per pixel**, the march takes fewer steps because the slope at the stone is 1: from the eye at
  a 1080p footprint, with no scout, 38 steps against 52 at rest and 35 against 45 deep (a CPU
  replica). Rays that run out of steps: 48 % against 70 % at Minimal's 34, 1 % against 8 % at
  High's 96.
- Together about 5 % more field work a pixel at rest and 30 % more at the deepest trance. **Not
  timed on a GPU.**
- The temple's fragment shader is 56.0 KB of WGSL at High and Extreme (was 51.8), under the
  gate's 64 KB; the scout's is 7.4 KB and the light map's 5.8 KB.

### Verification

- **The shader is the twin.** The shader gate builds the temple, the scout and the light map at
  three tiers and runs the built `ks_temple*` and `ks_templeTrap*` WGSL in JavaScript, statement
  by statement, against `templeDistance` and `templeTrap`: equal to twelve digits in doubles, and
  within 2e-5 in 32-bit floats, at points in the stone and in the open, for sMin, rest and sMax,
  at rest, with a level growing in, and at the tier's deepest.
- **The field.** Besides the two overstep tests: the temple repeats every period and mirrors in
  every cell face; a pearl on every knot and a thread along every line for every shape; the next
  knot's pearl where the inversion's arithmetic puts it; more inversions only add stone; a level
  grows in monotonically and in even steps, its colours easing in with it; the colour signal on
  a pearl, on a thread and across their join; the dive's lane and the eye's place clear for every
  shape, rest and deep.
- **Static gates**: typecheck, ts-ratchet, lint ratchet, architecture fitness, dependency
  boundaries, theme lifecycle, the IP-string gate.
- **Seen on a GPU (2026-11-12).** The playground on an RTX laptop GPU (WebGPU, and WebGL2 with
  `forceWebGL=1`), 30 fps cap, every row of the table below: open air round the eye and the core,
  pearls on every knot, no holes or block seams, no console messages. One fault, fixed: at
  `combo=9` hard-edged blocks of flat neon (orange in the rose mandala, pink in the teal chime)
  sat at the frame's edges in every sector. A CPU replay of those pixels' rays through
  `templeDistance` / `templeTrap` put them on a level-0 upright thread about 1.5 from the eye,
  `along` ≈ 0.86: one bead covering the thread's whole width, cut by the kaleidoscope's walls.
  The bead's width is now held in pixels (above). The scattered single-pixel beads on the far
  lace are the far beads as designed (1 to 2 px), unchanged.

![The strung net on a GPU](kaleidosonic-captures/strung-net.jpg)
*WebGPU, High, 1600 × 900, `t=10`: at rest with the card (`board=1`); `combo=9` (all three
stages of the kaleidoscope, after the bead fix); the four-line dive at 1.5 s; a perfect clear in
the amber gong (`mood=5`); a lock's flood (`locks=3&clears=3&event=lock&eventAge=3`); WebGL2 at
`combo=4`.*

**Verify on a real GPU.** `npm run dev:playground`, then
`/playground.html?effect=kaleidosonic&t=10&mood=0&maxFps=30`:

| Add | Look for |
|---|---|
| (nothing) | open air round the eye and the core; a great dark pearl with its nacre on every knot; a string of smaller pearls along the upright thread at the left; clean rims, no speckle or holes on thin threads |
| `&board=1` | the card and HUD over it; the core left of the card |
| `&locks=1&clears=1&event=lock&eventAge=3`, then `locks=3&clears=3` and `locks=6&clears=6` | the refold walk, settled: s = 1.25, then the strongest (1.31: lace round every knot) and the weakest (1.06: small pearls close to their knots, bare thread between) |
| `&combo=4`, `&combo=9` | the climb to the strongest shape and the net drawn deeper (fine pearls budding along the arcs, no foam), through the kaleidoscope's mirror at 4 and all its stages at 9 |
| `&event=lock&u=0.15&row=14&piece=O&eventAge=0.2` | the lotus in the air left of the card, the pearls round it flooding gold; `eventAge=0.7` the front crossing them |
| `&event=quad&eventAge=1.4` | the dive at mid-flight: the string of pearls sweeping close, nothing through the lens |
| `&event=perfect&eventAge=2.0&mood=5` | the knot pearls' figures flaring; circles round each string's hole, twelve meridians, no seams |
| `&quality=Minimal`, `&forceWebGL=1`, a 390 × 844 frame | thin threads surviving 34 steps; the WebGL2 backend; the core above the card |
| `&scout=0` | the same frame without the scout pass (no block seams with it) |

And the console: no WebGPU validation message (the pearl's figure and the beads take screen
derivatives inside the hit branch, as the veins always have).

## Captures

All playground shots are `src/playground/effects/kaleidosonic.effect.js` (the theme's own world
and post) at `quality=High`, 1600 × 900 on WebGPU unless stated, with the mock card and stats bar
(`board=1`). In-game shots are the real game on the dev server.

![The six moods](kaleidosonic-captures/moods.jpg)
*`t=10&mood=0…5`: rose mandala, violet hum, azure bell; teal chime, jade drone, amber gong. The
core hangs in open air left of the card; the pillars, arches and Chladni floors recede into each
mood's own dark.*

![The kaleidoscope](kaleidosonic-captures/kaleidoscope.jpg)
*The chain folds the lens: `combo=2` (the mirror: the core's image in the mood's other colour
right of the HUD), `combo=5&mood=2` (six sectors), `combo=8&mood=4` (twelve: a crown of jewels),
and a perfect clear's mandala (`event=perfect&eventAge=2.0&mood=5`).*

![A T-spin's roll](kaleidosonic-captures/roll.jpg)
*`event=twist&combo=3`, `eventAge` 0.3 → 1.8 s: the eye rolls a full turn with the mirror open;
the mirror's line turns with the core's bearing, so the core and its image wheel round the card
and the core never leaves the frame.*

![Gameplay events](kaleidosonic-captures/events.jpg)
*Row 1: an O locks at the board's left (`event=lock&u=0.15&row=14&piece=O`, 0.2 s and 0.7 s: the
lotus, then the stone flooding gold); a hard-dropped I on the right (`event=drop&u=0.85&mood=2`).
Row 2: a three-line clear (`event=clear&lines=3`, 0.6 s); a four-line dive at 0.9 s and 1.6 s.
Row 3: a back-to-back drone (`b2b=3&mood=3`); a level-up 3 s on; game over 4 s on (the light
sunk).*

![Quality tiers and WebGL2](kaleidosonic-captures/tiers.jpg)
*Minimal, Low, Ultra (soft shadows), and the WebGL2 backend at High with six sectors open
(`combo=5&forceWebGL=1`).*

![Phone](kaleidosonic-captures/phone.jpg)
*430 px wide: at rest (the core above the card, smaller), a chain of eight (the mirror square to
the core's bearing folds the frame top to bottom), and the same on WebGL2.*

![In the real game](kaleidosonic-captures/ingame.jpg)
*The real game, WebGPU, High: rest; hard drops striking beside the card and beyond the stats
panel; a two-line clear; a chain with the mirror open and a gold lock flooding the left; a
four-line dive; game over.*

![Clock-only drift in the real game](kaleidosonic-captures/clock-ingame.jpg)
*The real game at level 1 with no clears, one frame about every 50 s from 11 s to 360 s: the
moods turn with the clock alone.*

![The icon among its neighbours](kaleidosonic-captures/icon-picker.png)
*The icon at 80 px between its neighbours in the picker.*
