# Waves — the green room (visual overhaul, 2026-10-09)

The November 26 pass revisits the barrel, sea, animals, gameplay reactions and UI on Three.js r187.
Its audit, captures and verification are recorded under [November 26 visual audit](#november-26-visual-audit).

The original overhaul was implemented on branch `feature/waves-masterpiece` (worktree `serenity-blocks-waves`).
The November 16 and 17 passes cover light in the roof, sea life, smoother turns and the foam where
the lip lands. The original overhaul replaces the "sculpted
surf barrel" (a noise-textured cylinder with a painted sunset behind its far end) with the
inside of a breaking wave that is shaped and shaded as one: a lip that is thrown and falls, water
that is glass, and a board whose every move goes into it. That version used Three.js 0.186.1.
The game and the playground share the same wave world and post-processing.

| Before | After (High, native WebGPU) |
| --- | --- |
| ![before](waves-overhaul/before.jpg) | ![after](waves-overhaul/idle.jpg) |

## What the player sees

The rider's eye is inside the tube of a wave at the end of the day, looking down the line. On
the right the face of the wave rises: deep green glass, drawn up and over in long streaks, with
the evening mirrored in it. Overhead the roof is thin enough for the sky to burn through. On
the left the lip falls across the view as a tearing curtain, and past its edge the barrel opens
onto the sea: the horizon, bars of cloud lit from beneath, the low sun and its road of light on
the water. Far down the line the unbroken shoulder of the wave runs on, low and glassy. Drops
leave the lip's torn edge all along the throw and hang in the light (the whole scene runs in
slow motion, about a seventh of the real thing); where the sun stands behind them they spark.

The board card hangs in the middle of the tube. The lens is turned a little toward the face, so
the eye of the barrel sits clear of the card on the left and the face fills the right; with no
board on screen the eye comes back toward the middle, and on a tall phone the lens turns to
face the sun and dips, so the eye stands in the margin above the card and the trough runs
under it.

## How the wave answers the game

| The board | The wave |
| --- | --- |
| A piece locks | Its colour enters the roof beside the card and runs the whole arc over the eye of the barrel and down the falling lip, a stroke of light with a hot heart; when it reaches the lip's edge it falls from it as rain of that colour. Under the piece's column (beside the card's foot when the card leaves no water below it) a crown of drops in the same colour is thrown toward the viewer and a train of thin refracting rings spreads over the trough and climbs the walls. The column moves the start of the stroke along the roof and the row moves it down the tube, so no two pieces draw the same arc. |
| Hard drop | The same, struck harder: more drops, a longer stroke, a pulse of light in the water. |
| Lines clear | The lip throws a sheet of spray off its whole falling edge, and one ring of light per line comes down the tube toward the viewer, gold where the water is thin and green where it is deep, caught on every rib of the wall. The water lights from inside for a moment. |
| T-spin | The rings come down the tube as a screw, and a wheel of spray turns off the walls and is flung ahead. |
| Four lines | The wave holds. Its clock runs at a tenth of its speed for two seconds with the biggest throw of all hanging in the eye of the barrel: hundreds of drops, the large ones like beads of glass, each splitting the light a little toward a colour of its own. Then everything runs on. Nothing is simulated to make this happen; see "The clock" below. |
| A chain of clears | The water stays lit from inside, the lip keeps throwing, the evening leans toward gold and the barrel breathes a little wider. Dolphins leave the face of the wave ahead and cross the eye of the barrel: one at three clears, two at five, three at seven, four at nine. From seven the first of them is thrown so that the top of its leap crosses the sun. Each bursts out of the face in a boil of white water, water runs off its flukes and rains back under the leap, and it goes back in nose first: a crown closes over it, its flukes kick a plume up and back, and foam lies on the water where it went (see "Dolphin splashes"). |
| Perfect clear | The whole pod, and the sky goes to gold. |
| Level up | A set wave runs the length of the tube and the hour turns with it: see "The hours". |
| Game over, a new run | The barrel is back at rest and nothing is in the air; the hour turns back to the one the clock alone gives. |

`backgroundComboEffects` off silences all of it, `pieceLockRipple` off silences the locks, and
reduced motion stops the lens's sway and the four-line hold.

## The hours (added 2026-10-09, after the rebuild was on main)

As first merged the wave stood in one light for ever: golden hour at minute one and at minute
twenty, with a set wave as the only thing a new level did. Olov asked for variation, and for it
not to depend on levelling ("it have to change slowly over time aswell independently of the
level": some modes never level). Now the wave is the same wave all day and the hour turns.

| | | |
| --- | --- | --- |
| ![golden hour](waves-overhaul/hour-0-golden.jpg) golden hour | ![sunset](waves-overhaul/hour-1-sunset.jpg) sunset | ![afterglow](waves-overhaul/hour-2-afterglow.jpg) afterglow |
| ![moonrise](waves-overhaul/hour-3-moon.jpg) moonrise | ![first light](waves-overhaul/hour-4-dawn.jpg) first light | ![day](waves-overhaul/hour-5-day.jpg) the trade-wind day |

- **Six hours on a wheel**, in the order a day runs, which is also the order of their hues, so
  no two neighbours mix through grey: golden hour (the picture the theme was built to, unchanged),
  sunset (the sun a red coal low on the sea, the water jade), afterglow (the sun going under, a
  rose band on the horizon, the water turning violet), moonrise (a full moon where the sun stood,
  its road on the sea, the stars out, the water sapphire), first light (a pale sun through rose
  and lavender, aquamarine water) and the trade-wind day (a white sun, blue sky, turquoise water
  with the light right through it), then golden hour again.
- **One number says where the light stands**: `place = (level − 1) + clock / 100 s`. A new level
  turns it one whole hour, eased over the 3.4 seconds its set wave takes to run through the tube.
  The clock turns it by itself, one hour in a hundred seconds, in every mode. The two add. Within
  an hour the light rests on that hour's own colours for the first and the last 15 % and crosses
  to the next in between, so the six looks are really seen.
- **The clock sends set waves too**: half-way through every hour, as the light is crossing
  fastest, a smaller set wave runs the tube and the lip throws. A board that never levels gets
  one every hundred seconds.
- **The sun moves with the hour**: 8.5° up at golden hour, 4.2° at sunset, just under the
  horizon at afterglow, 10.5° as the moon, 2.6° at first light, 12.5° by day. The shafts, the
  road on the sea and the dolphin thrown "across the sun" follow it.
- **Everything is lit by the hour**: the sky function, what the water absorbs and what it
  scatters back, the light inside it, the cloud deck and its bars, sparks on the far sea, drops,
  spindrift, the dolphins' wet skin, the colour of the lens's shafts and its exposure. Piece
  colours are not touched: a locked piece still stains the wave with its own colour, and that
  reads at every hour.
- **A new run** turns back to the hour the clock alone gives, the short way round the wheel,
  eased like a level's turn. The clock itself runs on from game to game, so a second game
  starts in a different light from the first.

How it is done: `waves-hours.js` holds the table (23 colours and three numbers an hour) and the
wheel's arithmetic, three-free. The world blends two neighbouring hours on the CPU each frame
and writes the result into one uniform array of 23 rows (`createLight` in `waves-tsl.js` hands
the rows round as nodes); the sky and tube-environment functions stay laid-out and pure, with
the hour's colours passed in as parameters. Sky and water are written out per hour; the many
golden-hour constants elsewhere in the shaders are kept as written and multiplied by four
tints (`sunTint`, `fireTint`, `skyTint`, `waterTint`) that are all 1 at golden hour, so that
hour renders exactly as before. The level's turn is a closed form of the clock (from, to, the
moment it began), never an eased colour, so a seek and a replay still reproduce any frame and
the turn is the same at any frame rate. The pace (100 s an hour, 15 % rest) is my pick.

Playground: `hour=<place>` holds the light anywhere on the wheel (`hour=3` moonrise, `hour=2.5`
half-way from afterglow to it); without it `level=<n>` and `t=<s>` give the hour the game would
have. `sunAz`/`sunEl` hold the sun, and the hours then leave it alone.

## How it is built

Nothing is loaded and nothing is simulated on the GPU. The wave is a function; the theme ships
no models and no textures (a 512 x 512 noise field is baked on the CPU when it builds). Blender
was offered for this pass and not used: the only modelled thing is the dolphin, which is a loft
and five fins generated in a few dozen lines; the live Blender session on this machine was not
touched.

### Runtime modules (`src/themes/waves/`)

| Module | Owns |
| --- | --- |
| `waves-theme.js` | Lifecycle, renderer and its WebGL2 fallback, gameplay subscriptions, layout watch, settings, capture flags. The same adapter as the other rebuilt themes. |
| `waves-director.js` | The game's events → `lock`, `clear`, chain, level (pure). |
| `waves-world.js` | Composition root and choreography: the clock, the event tables, where on the water each event lands, what each event does. |
| `waves-core.js` | The wave as plain functions (the section, the lip's angle along the line, the shoulder), the flow, a ray cast against the tube, the noise bake. Three-free. |
| `waves-hours.js` | The six hours (every colour of the sky and the water, the sun's height, the stars, the lens) and the wheel they stand on: where a level and the clock put the light, how two neighbours mix, the clock's own set waves. Three-free. |
| `waves-composition.js` | The camera rig per aspect; the live board, card and stats-bar rectangles. |
| `waves-tsl.js` | The same shape on the GPU, the sky as a function of direction, and the tube's optics: a closed-form ray inside the tube and what it sees. |
| `waves-water.js` | The one sheet of water (sea, trough, face, roof, lip): ripples, rings, the mirror, light through the water, ribbons, bands of light, foam, the torn edge. |
| `waves-sky.js` | The dome: sun, cloud deck, bars of cloud over the horizon, the far sea and its sparks. |
| `waves-spray.js` | The lip's standing rain, the pool of thrown drops, spindrift. |
| `waves-life.js` | The dolphin and the pod's leaps (and when it meets the water: flukes out, nose in, flukes under). |
| `waves-splash.js` | A dolphin's splashes, choreographed from its leap, and the pool of white water. |
| `waves-post.js` | Bloom, the sun's shafts, a hue-preserving filmic curve, grade, calm zones behind the card, FXAA. |
| `waves-quality.js` | One table for everything a tier scales. |

### Techniques (three 0.186.1)

- **One sheet, folded in the vertex stage.** A flat grid (rows across the wave, columns down the
  line) is folded into the wave by `createWaveShape`: rows below zero are the sea and the
  trough, rows above it sweep an arc of an ellipse as far round as the lip has fallen *at that
  distance*. The lip's angle falls from "touching the trough" near the viewer to "just
  feathering" at the crest ahead, so the tube is an eye-shaped opening by construction; beyond
  the crest the section relaxes into the hump of an unbroken swell and loses height. Opening
  the barrel, a set wave and the slow swell of the glass are uniforms; nothing is rebuilt.
  `waves-core.js` holds the same functions on the CPU, for aiming and for tests.
- **Water as glass.** The fragment stage does not paint a wall. It has the surface's slope
  (three scales of one noise field's baked derivative, carried along the flow and drawn out
  along it into the ribs a tube has, plus the rings of every recent lock) and from it:
  - *the mirror*: a Fresnel reflection traced **once, in closed form, inside the tube**
    (`tubeTrace`: a ray against an elliptic pipe and the trough, then "is there lip at that
    angle and distance?"). The face mirrors the eye of the barrel and the burning lip; the
    trough mirrors the roof; the low sun lands on the wall as sparks. The wall itself swells,
    bowls and relaxes into the shoulder, so a point of it can lie outside the pipe the trace
    knows; the ray's start is drawn in toward the pipe's middle first (without that, patches of
    the wall mirrored "the sea in front of the curtain" and showed as hard-edged dark shapes).
  - *through the water*: where there is sky behind the surface (roof and lip) the fragment sees
    the sky function along its bent view ray, dimmed and turned emerald by the metres of water
    the light crossed (`exp(-absorption * thickness)`, thickness growing from the lip's edge);
    where there is wave behind it (the face) it sees the water's own scattered green, brighter
    looking toward the sun.
  - *bars of light*: what the moving roof lets through lands on the face in long soft bars,
    drawn out along the flow like everything else on the wall.
- **The sky is a function.** `wavesSky(direction)` is used by the dome, by every reflection and
  by everything seen through the water, so the three always agree. Below the horizon it returns
  the far sea.
- **The torn edge.** The lip's edge is cut by a noise drawn out along the flow, and its last
  centimetres are dithered away grain by grain: spray, not a line. The standing rain leaves
  from inside that edge.
- **Ribbons, rings and bands are rows in three small tables.** Each row is stamped with the
  moment it began; the water's shader loops over the live rows (kept compacted at the front,
  with a count) and evaluates where each is *now*. A ribbon is a comet in surface coordinates
  that runs round the tube faster than the water; a ring is a short wave train whose slope is
  added to the surface's, so it bends the mirror and the sky like a real ripple; a band is a
  ring round the tube coming toward the viewer (with a twist: a screw).
- **Drops fly in closed form.** A drop is written once, when it leaves (place, velocity,
  time), and the vertex stage flies it from there under the wave's slow gravity. Nothing is
  stepped per frame, on either backend.
- **The clock.** The world has its own clock, and every moving thing reads it: the flow, each
  drop's flight, each ribbon. Four lines slow that clock to a tenth for two seconds. Because
  drops are closed form, the hold costs nothing and every drop hangs exactly where its flight
  had brought it. The throw that fills the hold is written partly "already in flight" (birth
  times in the past), so the sheet of spray is in the air the moment the lines clear.
- **Dolphins are instances with a pose.** One lofted body with a dorsal fin, pectoral fins and
  flukes, drawn once for the whole pod; each animal is twelve numbers (place, heading, arch,
  beat) the CPU writes from a ballistic arc. A long chain's first leap is solved so that its
  top lies on the line from the eye to the sun.
- **Shafts in two short marches.** The post stack walks each pixel toward the sun's place on
  screen and gathers what glows near it, on a half-size target, then walks that result over one
  step to fill the gaps: the smoothness of a long march with no jitter. Dark water between a
  pixel and the sun cuts its beam, so the lip's torn edge rules the light into rays.
- **Hue-preserving everything.** The filmic curve, the bloom's knee and the shafts' clamp all
  work on the brightest channel, so emerald stays emerald and the low sun stays orange; only
  the disc and its sparks roll to white.

### Quality tiers

| Tier | Mesh (arc rows, near step) | Noise | Mirror | Light bars | Rings / ribbons | Rain / thrown drops / white water | Dolphins | Bloom, shafts, FXAA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Minimal | 56, 0.42 m | 128 | sky lookup | no | 4 / 5 | 420 / 420 / 16 | 3 | none |
| Low | 72, 0.34 m | 256 | sky lookup | no | 5 / 6 | 700 / 700 / 24 | 4 | none |
| Medium | 96, 0.26 m | 256 | traced | yes | 6 / 8 | 1,300 / 1,300 / 32 | 5 | bloom, 14-step shafts at a third, FXAA |
| High | 128, 0.20 m | 512 | traced | yes | 8 / 10 | 2,200 / 2,400 / 48 | 6 | bloom, 20-step shafts at half, FXAA |
| Ultra | 160, 0.16 m | 512 | traced | yes | 8 / 12 | 3,200 / 3,000 / 56 | 7 | bloom, 24-step shafts, FXAA |
| Extreme | 192, 0.13 m | 512 | traced | yes | 8 / 12 | 4,200 / 3,600 / 64 | 7 | bloom, 28-step shafts, FXAA |

Every tier keeps the whole picture and every event. The pixel-ratio caps are the other rebuilt
themes' (0.75 at Minimal to 1.6 at Extreme).

### The icon

The theme icon is a frame of the new scene in the house style (a 512 px full-bleed circle on a
transparent ground): the eye of the barrel with the sun in it and the wave wrapped round it,
drawn by the theme's own renderer through the playground's icon lens
(`playground.html?effect=waves&orbit=0&hud=0&t=20&quality=Ultra&icon=1&iconFov=70&iconYaw=0.3&iconPitch=0.05`),
captured square and baked with a strong lift in saturation and contrast: ungraded, the frame
read pale beside its neighbours at picker size. Shown at picker size beside two other
candidates, the previous icon and four neighbours:

![icon](waves-overhaul/icon-at-picker-size.jpg)

The choice (the first one) is the author's; it has not been reviewed by the project owner.
Both copies (`src/themes/waves/waves-theme-icon.png` and the byte-identical
`public/assets/themes/waves-theme-icon.png`) were replaced.

## Verification

- **Playground** (`?effect=waves&orbit=0&hud=0`): every playground frame in this record, each
  with a clean console (no WebGPU validation errors, no TSL warnings), on native WebGPU and with
  `forceWebGL=1`, at High, Medium, Low and Minimal, at 1600 x 852 and 430 x 850. Captures went
  through Electron under the machine's shared GPU lock rather than the browser MCP; the look
  was first iterated on the CPU renderer (SwiftShader, the WebGL2 backend of the same code),
  which needs no lock. Events are reproducible with
  `&t=20&board=1&event=lock|drop|clear|quad|twist|perfect|levelUp`, `&eventAge=<s>`,
  `&lines=<n>`, `&u=0..1&row=0..19`, `&color=<hex>`, `&combo=<n>`, `&locks=<n>`,
  `&leap=<n>&leapAge=<s>&hero=1`; `&quality=<tier>` picks a tier.

  | A lock | A hard drop | Three lines |
  | --- | --- | --- |
  | ![lock](waves-overhaul/lock.jpg) | ![hard drop](waves-overhaul/hard-drop.jpg) | ![three lines](waves-overhaul/three-lines.jpg) |

  | Four lines, held | Four lines, released | A chain of seven |
  | --- | --- | --- |
  | ![four lines held](waves-overhaul/four-lines-hold.jpg) | ![four lines released](waves-overhaul/four-lines-release.jpg) | ![chain](waves-overhaul/chain.jpg) |

  | Perfect clear | No board (menus) | WebGL2 backend, High |
  | --- | --- | --- |
  | ![perfect](waves-overhaul/perfect.jpg) | ![no board](waves-overhaul/idle-no-board.jpg) | ![webgl2](waves-overhaul/webgl2-high.jpg) |

  | Low | Minimal | Tall screen, Low, WebGL2 |
  | --- | --- | --- |
  | ![low](waves-overhaul/low.jpg) | ![minimal](waves-overhaul/minimal.jpg) | ![portrait](waves-overhaul/portrait-low-webgl2.jpg) |

  Most of these frames were taken before the last round of fixes that the tests prompted (see
  Tests); those fixes do not change the picture. The lock, hard-drop, WebGL2, Low, Minimal and
  tall-screen frames were retaken after them: in the playground `locks=<n>` now plays its
  warm-up locks just before the event instead of six seconds earlier, so their strokes and
  rings are in the frame as well.
- **In the game, in play**: a scratch Electron harness booted the real game on the worktree's
  dev server, pinned the theme, started a single-player session and sent a hard drop, a
  two-line clear, four single clears in a row and a four-line clear through the game's own
  event bus, then a game over. The console carried nothing from the theme (0 warnings, 0
  errors) in two runs out of two. Live changes of quality (High to Medium to Low to High)
  rebuilt the scene each time and kept it running on one canvas; switching to another theme
  left no canvas behind. The same harness on the CPU renderer ran the game on the WebGL2
  backend without an error.

  | At rest | A lock (two strokes over the roof, a crown beside the card) | A chain | Four lines |
  | --- | --- | --- | --- |
  | ![in game](waves-overhaul/in-game.jpg) | ![lock in the game](waves-overhaul/in-game-lock.jpg) | ![chain in the game](waves-overhaul/in-game-chain.jpg) | ![four lines in the game](waves-overhaul/in-game-four-lines.jpg) |

- **In the game, lifecycle**: `node scripts/validate-all-themes.mjs --theme waves` against the worktree's
  dev server, as the script stands on `main` (no local patch): PASS, 107 checks, 0 lifecycle
  failures, 0 console errors, 0 process failures, in one run. It boots the real application in
  a fresh profile, reaches the theme through the theme collection, switches to it and away
  from it and watches each owner let go. Its capture is the new
  `docs/theme-screenshots/waves.png`.
- **Phone emulation**: `scripts/validate-mobile-webgl2.mjs --theme=waves` (software WebGL2 in
  Playwright's Chromium at 390 x 844 and 844 x 390, device pixel ratio 3; Playwright borrowed
  from another checkout, since this repository does not install it) passes at Low and at
  Minimal, with a known-good theme run beside it as a control. Its verdict was "pass" the first
  time too, but its screenshots showed black blocks where the sun's sparks belonged: on those
  two tiers the mirror looked the sky up along a direction a hair longer than unit, and the
  sun's disc overflowed to infinity (the RTX had drawn the same pixels as saturated white).
  The sky now clamps its sun term and the direction is normalised; the check was run again and
  its pictures are clean, and the Low, Minimal and tall-screen frames above were retaken on
  the GPU afterwards. The script's tables were updated: Waves moved from the themes with a
  legacy `qualityPreset` to the node scenes that must not fall back to a classic twin. This is
  emulation, not a phone.
- **Build and gates** (on `main` c3ebe2f5 plus this change; `main` then moved, and the merge
  candidate on 49b837e6, which adds the Winter rebuild, had to pass the same gates and the full
  suite again before it could be pushed): `npm run build` (boot closure OK;
  the theme chunk is 73 kB before gzip, 27 kB after), `typecheck`, the TypeScript ratchet,
  `lint:ci` (709 errors against a baseline of 807: the count shrank, and the baseline was left
  alone), the architecture fitness check, `audit:theme-lifecycle`, `check:boundaries`,
  `perf:budgets:gate`, `check:release-gates`, `check:ip-strings` and `check:pages-artifact` all
  pass. ESLint reports 0 problems in `src/themes/waves` and the playground effect.
- **Tests**: 245 tests in seven suites under `tests/unit/waves-*.test.js`: the wave's shape
  and the ray cast, the facing of the generated meshes (the folded grid, the dolphin), the
  director, the world's choreography, the pod and the spray, the theme adapter and the
  playground effect. They were written by a second agent from the modules alone, and found
  defects that are fixed here: a point low on the face was filed as trough when a splash asked
  where it was; a new run did not rewind the level, the counters or the cursor of the light
  bands, so a replay did not reproduce a frame's state; a clear with a line count that was not
  a number put NaN into the barrel's opening until the next reset; a ray down the middle of
  the tube answered with a point that was not on the wave; a dolphin whose landing fell inside
  one long frame went back into the water without a splash; the fallback layout was computed
  from the drawing buffer instead of from CSS pixels; and the URL catalogue still listed a
  validation flag the theme no longer reads. The repository's full unit suite on the final
  tree: 749 files, 12,189 tests, of which 12,185 passed and 4 failed in the parallel run. Three of
  the four (`odyssey-cloud-field`, `odyssey-benchmark-chain-policy`,
  `protocol-wire-source-contract`) are time budgets that were missed with the machine busy;
  all three passed when run alone straight afterwards. The fourth, `odyssey-level-briefing`,
  expects "250,000" and gets this machine's Swedish locale's "250 000"; it has nothing to do
  with this change (CI runs in en-US), but it was not re-checked against an untouched `main`
  today. That full run came before the last fix (the sky lookup on the two lowest tiers,
  four lines); after it the static gates, the build with its shipping checks and the 48
  suites this change can touch (751 tests) were run again and all pass.

### The hours (2026-10-09, on `main` 23de62ab plus that change)

- **Playground, native WebGPU on the RTX**, each with a clean console: the six hours at rest
  (the frames in "The hours"), the half-way blends afterglow to moonrise and moonrise to first
  light, a four-line clear by moonlight, dolphins by day, a hard drop at afterglow, a new
  level half-way through its turn, Low at moonrise, Minimal by day, a tall screen at moonrise
  and at sunset with a clear, and the clock's own drift at `t=250` with no level: 17 frames.
  The look was iterated first on the CPU renderer (the WebGL2 backend of the same code): all
  six hours, all six half-way blends and events at five of the hours, 22 frames, clean too.
  `hour=<place>` reproduces any of them.

  | Four lines by moonlight | Dolphins by day |
  | --- | --- |
  | ![four lines at moonrise](waves-overhaul/hour-moon-four-lines.jpg) | ![dolphins by day](waves-overhaul/hour-day-dolphins.jpg) |

- **In the game**: the harness sent three real `LEVEL_UP` events through the game's own event
  bus and read the theme's state after each. Golden hour at the start (place 0.11 on the
  wheel: eleven seconds of clock); half-way through the first turn the place read 0.64 with
  the set wave in the tube and the sun down from 8.5° to 5.2°; then sunset (1.16), afterglow
  (2.21, the sun at −0.2°) and moonrise (3.26, the moon at 10°); a lock and a two-line clear
  by moonlight; and after a game over, golden hour again (0.33: the clock's own place). No
  warning and no error from the theme. Because the events were sent directly, the game's own
  level counter stayed at 1 in these frames.

  ![the hours in the game](waves-overhaul/hours-in-game.jpg)

- **Phone emulation**: `scripts/validate-mobile-webgl2.mjs --theme=waves` passes at Low and at
  Minimal, and its pictures were looked at this time (clean). It draws golden hour only; the
  other hours differ in uniforms, not in shader code.
- **Tests**: a new suite, `tests/unit/waves-hours.test.js` (30 tests): the table, the wheel's
  arithmetic, that no two neighbours mix through grey, and the world: the clock alone turns
  it through every hour, a level turns it one hour over the set wave's passage and the same
  way at any frame rate, level and clock add, a new run turns back the short way, a held hour
  and a held sun stay held, the stars, what the lens is told, and the clock's own set wave.
  Three older tests were brought in line (the pod's hand-made uniforms now carry the hour's
  light, the post state has two more fields, and a test that ran the world for forty seconds
  met the clock's set wave at the fiftieth).
- **Build and gates**, on the working tree: `typecheck`, the TypeScript ratchet, `lint:ci`,
  the architecture fitness check, `audit:theme-lifecycle`, `check:boundaries`,
  `perf:budgets:gate`, `check:release-gates`, `npm run build` (boot closure OK; the theme
  chunk is now 80 kB before gzip, 30 kB after), `check:ip-strings` and `check:pages-artifact`
  all pass. The full unit suite: 780 files, 13,567 tests, one failure, the Swedish-locale
  `odyssey-level-briefing` test described above. After that run three lines changed (the post
  state hands out a copy of the shaft colour, and two descriptions); ESLint, the type check
  and the eight Waves suites with the URL catalogue's were run again on the result.
  `validate-all-themes` was not run again: the adapter and its lifecycle did not change.

### Frame pacing (an observation, not a budget)

The in-game harness counted animation-frame intervals in a visible Electron window with a
1584 x 813 canvas, High, native WebGPU on the RTX 3070 Laptop GPU, **while a dozen other
sessions were using the machine**. The first run read 130 frames a second (median interval
7.7 ms, 99th percentile 31 ms through the events); the second, which overlapped this change's
own static gates, read 116 (median 7.6 ms). By ADR-0016 none of this may be quoted as a
budget or a comparison. The theme perf lane was not run, and there is no reading at all for
integrated or phone GPUs: the lower tiers are untested on real low-end hardware. How long the
first activation takes to compile its pipelines was not measured either.

## Second pass: the lip and the glass (2026-10-21)

Olov: improve the visuals, effects, atmosphere and graphics in the Waves theme.

**What read as computer graphics** (1:1 crops at 1920 × 1080): the falling lip was a pale, icy
curtain ending in long regular icicles, its last centimetres cut by a per-pixel hash (a screen
door on a single-sampled pass); and the face was a long exposure: its ribs were read from the
noise drawn out 8:1 along the flow and tilted only across it, so every rib was a hairline, the
evening it mirrored was smeared into brown scratches, and foam threads 80–125:1 long striped it.

![The lip before and after](waves-overhaul/second-pass-lip.jpg)

**The lip** (`waves-water.js`).
- *Torn, not combed:* the tears are drawn out about 3:1 (lobes and tongues a hand to an arm
  long), frayed finer at their tips, and the last of the edge is a fine lace of the water's own
  noise (it stays on the water as it moves) written as the water's alpha. The water now cuts at
  half that alpha (`alphaTest` 0.5 with `alphaToCoverage`): by coverage on the tiers with MSAA,
  by a plain test on the others. The screen-space hash is gone.
- *Glass, not milk:* a sheet seen at a slant is crossed on a longer path than it is thick, so the
  thickness the light crosses is divided by how squarely the eye meets the surface (floored at
  0.28) and the lip and roof turn green where they curve away. The milk of the aerated lip is
  about half as strong, and its white edge narrower.
- *A fringe of the sun:* along the torn edge the thin water carries the sun's own colour
  (`bloom` × `fireTint`), strongest looking toward the sun, a little all along the lip: at sunset
  the lobes are rimmed rose-gold.

![The face before and after](waves-overhaul/second-pass-face.jpg)

**The face.** The ribs are read 3.6:1 instead of 7.7:1 and every scale tilts along the flow as
well as across it; the colour bands they carry are about half as strong; from High up a fine chop
near the eye (one more read; the tiers below take the lip's lace from a read they already make)
gives the glass its glitter; foam threads are thinner, rarer and a third as strong. The face still
reads as moving water drawn up the wall, but as glass with crisp reflections, not a smear. The
gain here is smaller than the lip's.

**Antialiasing.** The scene pass takes the shared samples (`sceneSamples`: 4× MSAA from High up
with the game's antialiasing on, as the ten themes of 2026-10-16 do), and FXAA runs only on a
single-sampled pass. The playground reads `msaa=<n>` to override it.

![The hours and a lock, before and after](waves-overhaul/second-pass-hours.jpg)

**Verified.** Playground on WebGPU (RTX 5080 Laptop, a scratch Electron batch on a private dev
server, the before frames from a detached worktree at the branch's base on its own server): six
hours, the board at rest, a lock at sunset, a 430 × 852 portrait, Low, Minimal and the WebGL2
backend; every console clean. A new shader gate, `tests/unit/waves-shaders.test.js`, builds
every material in the wave through the WGSL and GLSL builders at High and Minimal (no warning,
no NaN, no stringified node, no var read before it is assigned) and pins the coverage cut; the
Waves suites (283 tests with the URL catalogue's) pass; `validate-all-themes --theme waves` PASS
(0 lifecycle failures, 0 console errors); the static gates and the build pass. Frame cost at 2538 × 1544, interleaved
five rounds with the base (each frame's node frame advanced, the queue drained): base High
2.69 ms, this pass 2.58 ms with MSAA and 2.45 ms without, within the noise of a machine other
sessions were using (earlier quieter runs read up to 0.45 ms more for this pass on High). **Not
done:** an integrated GPU or a phone; the real game with a real board beyond the lifecycle
check; anyone watching the torn edge move.

## Dolphin splashes (2026-10-26)

Olov: "can we have a little better water splashes from the dolphins in the waves theme?"

**What was wrong.** Each dolphin threw the same crown as a locked piece: 26 white drops of 2–6 cm,
once where it left the face and once where it went back in. The dolphins leap 9–18 m from the eye,
where a pixel is 1.5–2.5 cm across at 1600 × 900, so a drop drew one to three pixels and the
splash was all but invisible against the evening (the "Before" column below). And the splash going
in fired when the *middle* of the body reached the water, 0.45–0.85 s after the nose had gone in
without a ripple.

![Before and after: a dolphin breaking out of the face and going back in](waves-overhaul/dolphin-splash.jpg)

**What it does now** (`waves-splash.js`, written in one go from the leap).
- *Breaking out of the face:* a burst of water shoved out ahead of the body in a cone about its
  heading; a rim of spray thrown off the face round the hole, the face's flow dragging it up;
  a sheet of water drawn up through the hole after the body until the flukes are out, and their
  flick as they leave it; then drops running off the flukes and fins over the first half of the
  leap, slower than the body, so they peel off behind and below it and rain back. Backlit, the
  trail is a chain of sparks; the hero leap draws it across the sun. Five soft puffs of white
  water boil round the body and in front of it (never only behind it, where its own body hid
  them in the first try) and hide the moment it breaks the surface.
- *Going back in:* the nose cuts in and throws two low sheets aside along the slit; the water
  closes over the body in a crown thrown higher on the side it went toward; the flukes go under
  last and kick a plume of spray and big drops up and back, never higher than the top of the
  leap. White water boils up in the crown and the kick, and two patches of foam lie on the water
  for about four seconds.
- *When:* the pod now knows when the flukes clear the face, when the nose touches the water on the
  way down and when the flukes go under (`surfaceTimes` in `waves-life.js`, solved once per
  leap). The splash going in fires as the nose touches, and a dolphin is always drawn until its
  flukes are under (the fixed 0.9 s it was kept after the middle went in happened to cover the
  slowest, 0.86 s; now that is a rule, not a margin).
- *Seen from far off:* a splash throws its drops as clumps, drawn bigger with the distance from the
  eye (`splashReach`: 1× within 7 m, up to 2.6× at 18 m), and its white water by the square root
  of that, so it reads at the distance the pod leaps; up close nothing changes.
- *Closed form, like everything in the air here:* every drop and puff carries its own birth on the
  world's clock (the trail's up to three seconds ahead), so a splash is the same at any frame rate,
  holds with the four-line hold, and a seek replays it exactly.

**The white water** is a new pool (`FoamPool`, part `foam`): camera-facing puffs torn by the
water's noise like the spindrift, a little whiter, thrown out under drag, spreading and thinning;
one lying on the water is wide and low and lingers. A puff takes a spent slot, else the one
nearest its end, never one still to be born.

**Cost, by construction** (no GPU timing: other sessions were using both GPUs). One more draw call
of 16–64 instanced quads (by tier; 48 on High), two noise reads per covered pixel over sprites
30–60 px across at 1600 × 900, while a splash shows. The drops go to the existing spray pool: 310 a
leap at High (`splashDensity` scales them down to 62 on Minimal's smaller pool and never above
High's on the larger ones), written on the CPU once per surface break. Even the whole pod's
splashes written at once leave more than a fifth of every tier's pool (High: 1,860 of 2,400 for
six dolphins; in play they come 0.6 s apart and their two splashes five seconds apart), and a full
pool thins what hangs in the air as it always did. The shader gate (`waves-shaders.test.js`)
builds the new material on both backends.

**Verified.** Playground on WebGPU (RTX 5080 Laptop, a scratch Electron batch on a private dev
server, the before frames from the same server with the change stashed): one dolphin through its
whole leap at golden hour (full frames and 1:1 crops at 2400 × 1350), the hero across the sun, a
pod of four, moonrise and the trade-wind day; every console clean. New tests
(`tests/unit/waves-splash.test.js`): the nose, flukes and hole timings against the drawn pose; the
splash going in fires as the nose touches; where and when each part of both splashes leaves the
water, that the trail lags the body and the kick stays under the leap; the white water stands
round and in front of the body, foam lies on the water and outlives the boil; the pool's slots;
density per tier; the world hands each leap to its splash (the first captures still showed the
old 26-drop crown because a callback dropped the leap; this test fails on that) and replays it the
same way. **Not done:**
the real game, an integrated GPU, and anyone watching a pod leap in motion.

## Third pass: light in the water, a living sea, an effect for every event (2026-11-16)

Olov asked for an audit of everything that makes up the theme and for the theme to be taken to
"one of the most visually stunning themes in my game": a wave tunnel with convincing water, light
through it, spray and foam; variety over time; much more, and much more varied, sea life (Blender
allowed); and an effect of its own for every event, the biggest moments the most spectacular,
with play still smooth and easy to read.

| Before (2026-10-26) | After |
| --- | --- |
| ![before](waves-overhaul/mp-before.jpg) | ![after](waves-overhaul/mp-idle.jpg) |
| ![before, with the board](waves-overhaul/mp-before-board.jpg) | ![after, with the board](waves-overhaul/mp-idle-board.jpg) |

### What the audit found

Read from 1:1 crops and one capture per event, at the theme's own lens with the board on screen:

- **The face was the weakest half of the frame.** With the card in the middle, the right 40 % of
  the screen is the wall of the wave two to four metres from the eye. There it was a dark teal
  smear: its only pattern was noise drawn out along the flow, its weak mirror of the evening lay
  on it as brown blotches, and its foam was long white hairlines that read as scratches on glass.
- **The roof passed light but did not hold any.** Thin water was shaded as clear glass: it showed
  the sky behind it, dimmed. Over the eye of the barrel that sky is the grey-violet of the zenith,
  so the roof read as milk. A backlit lip glows in the water's own colour; ours did not.
- **Hard dark dashes on the sea at the foot of the wave**: stair-stepped, a pixel tall, crawling.
- **Nothing lived in it.** One animal (a lofted dolphin with flat fins, no eye), one move (a
  ballistic arc), only when a chain reached three clears, and leaving from behind the card: the
  first third of every leap was hidden. Between chains the sea was empty for ever.
- **Every event was the same two things at different sizes**: drops off the lip and a band of
  light on the wall. A twist was a thin arc of drops; two lines were close to invisible a second
  later; four lines (the biggest thing the board does) was a sparse halo of beads.
- **The wave never changed.** The hours turned its light (kept: that works), but its foam, its
  wind and its weight were the same at minute one and minute forty.

### The wave

- **Light in the roof.** A thin sheet now scatters what crosses it: the roof and the lip glow in
  the hour's water colour, brightest toward the sun (`sheet` in `waves-water.js`: what the sheet
  keeps of the light, by its thickness, times the hour's scatter). Golden hour is emerald glass
  with the sun in it; the day is turquoise; moonrise is sapphire. This one term changed the
  picture more than anything else in the pass.
- **The face is water, not a smear.** Three things replaced the hairlines and the blotches:
  *foam lace* low on the face and on the trough at its foot (thin threads between cells, in
  rafts, drawn up and stretched by the flow); *a net of caustic light* higher up the wall, under
  the roof that folds it (two nets of cell walls sliding through each other, bright where they
  meet); and a wall that is deep and blue at its foot and luminous toward the roof. Both nets are
  read from one new baked texture of foam cells (`bakeFoamLace`: the distance to the nearest wall
  between jittered cells, so the shader draws a thread as thin as it likes). The first attempt
  drew them as contour lines of the water's noise and came out as marbled paint (skill note #1302).
- **The dashes are gone.** A ripple on the flat sea could tip the mirror's ray under the horizon,
  where it met "dark water" by a hard per-pixel choice. A level surface's mirror now always looks
  up (#1303).
- **The sea has states of its own.** Beside the six hours there is a second, slower wheel
  (`SEA_STATES` in `waves-hours.js`, 73 s a state, no multiple of the hours' 100 s): *glass*,
  *offshore wind* (the lip tears longer, its rain leaves harder, the plume off the shoulder
  streams back), *heavy* (the barrel stands wider, the landing boils, more lace) and *sparkling*
  (a livelier surface, a brighter net). Six hours by four seas, each crossing the other.
- **Under the moon the sea carries its own light**: what is stirred burns cold for a moment (the
  lace, the boil under the lip, the rings a piece lays, the edge of anything swimming in it).

| Sunset | Afterglow | Moonrise |
| --- | --- | --- |
| ![sunset](waves-overhaul/mp-hour-1.jpg) | ![afterglow](waves-overhaul/mp-hour-2.jpg) | ![moonrise](waves-overhaul/mp-hour-3.jpg) |

| First light | The day | A heavy sea at golden hour |
| --- | --- | --- |
| ![first light](waves-overhaul/mp-hour-4.jpg) | ![day](waves-overhaul/mp-hour-5.jpg) | ![heavy](waves-overhaul/mp-sea-heavy.jpg) |

### The sea life

Six animals (seven until 2026-11-17, when the flying fish were taken out: see "Fourth pass"),
modelled in Blender from numbers (`scripts/blender/waves_sea_life_assets.py`, on the
Ocean theme's builder: smooth masses and airfoil fins as one signed distance field, meshed,
decimated, every vertex told what it is). Three are new for Waves: a **bottlenose dolphin** (a deep
chest, a short stout beak under a round melon, a tall hooked fin, a mouth line, an eye, a
blowhole), a slender **spinner dolphin** (a long thin beak, an upright fin, three tones in
bands) and a **shearwater**. The **humpback**, the **manta** and the **green
turtle** are the Ocean's own designs at Waves' triangle counts. One file, 435 kB
(`src/themes/waves/assets/sea-life.glb`), read by `waves-cast.js`; the wave runs without it until
it arrives.

![A leap, close](waves-overhaul/mp-leap.jpg)

**What they do** (`waves-acts.js`: each is written once and is then a closed form of the world's
clock, like the spray, so it holds with the four-line hold and replays exactly):

| Act | Who | What is seen |
| --- | --- | --- |
| ride | dolphins, the turtle, the manta | Inside the wall of the wave beside the rider, their backs to the tube, weaving up and down the face as they go down the line: lit from above through the wave, the net of its light sliding over their backs. |
| roll | dolphins | Through the trough: backs and fins through the surface and under again, pods abreast, sometimes a calf; with a tall rise, low clean leaps. |
| leap | dolphins | Out of the trough at the foot of the wave (clear of the card), four ways: a plain arc, a spinner's spin about its own length (two to five turns), a somersault, a breach onto its side. |
| breach, fluke, blow | the humpback | Far out: thrown clear of the sea and over onto its back; its flukes lifted as it sounds; a spout and a rolling back. |
| soar | shearwaters | Across the opening in long banked swoops, a few beats as they climb. |

**Seen through the water.** An animal is drawn twice from one buffer: by an ordinary material
where it is in the air, and by a second one whose depth test passes only *behind* what is already
drawn, so the part of it behind the surface shows through the glass, turned to the water's colour
by the metres over it and soft at its edge (#600). A dolphin leaving the face is one body in two
lights with no seam to manage. And an animal in the air marks itself in the scene's alpha so the
lens keeps its glare off it: a leap across the sun is a dark wet shape with a burning edge, not
the pale ghost the bloom and the shafts made of it (#900).

| Riding the wall (a chain of six) | The same under the moon | Rolling through the trough |
| --- | --- | --- |
| ![ride](waves-overhaul/mp-ride.jpg) | ![ride, moon](waves-overhaul/mp-ride-moon.jpg) | ![trough](waves-overhaul/mp-trough.jpg) |

**The sea's own visits** (`waves-ambient.js`). Whatever the board does, every eight seconds the
sea may send something: a pod in the wall (one to four, bottlenose or spinner, perhaps a calf), a
pod through the trough (away, toward the rider, or across), a far pod over the sun's road, one
dolphin thrown clear in one of the four ways, a turtle or a manta in the wall, a whale
(a blow, its flukes, or, one visit in fifty, the whole animal), shearwaters. Which, and every
number of it, is drawn from the visit's place in time and the world's seed alone: the same second
always holds the same sea (a seek, a replay, a rebuild), the same kind never comes twice in a
row, and nothing repeats for many minutes. About one visit in sixteen is a rest.

| A humpback out at sea |
| --- |
| ![breach](waves-overhaul/mp-breach.jpg) |

### What the board does now

| The board | The wave (new in this pass in **bold**) |
| --- | --- |
| A piece locks | Its colour arcs over the roof and falls from the lip as rain; a crown and rings where it went in. |
| Hard drop | The same, struck harder, **and the water stands up: a spout in the piece's colour beside the card's foot, white water at its base.** One struck straight after another is a small one (a drop a second otherwise stood a forest of them beside the board). |
| Lines clear | A sheet of spray off the lip, a ring of light down the tube for every line, **and the white water heaves where the lip lands on the sea: a little for one line, over the rider's head for four** (2026-11-17; until then fish were startled out of the trough). |
| Twist | The rings come down as a screw, a wheel of spray, **and a spinner dolphin answers with its own: thrown clear, turning on its length, a turn more for every line.** |
| Four lines | The wave holds with the biggest throw hanging in the air, **and the tube spits: the mist a collapsing barrel squeezes out of itself, blown from behind the rider out through the eye, hanging in the light while the clock is held.** |
| A chain of clears | Dolphins over the water, one more at three, five, seven and nine clears, the first past seven across the sun, **each flown its own way; from four clears on the pod is also in the wall beside the rider.** |
| Perfect clear | The whole pod, the sky to gold, **and a humpback thrown out of the sea in the eye of the barrel, fifty to sixty-five metres off, beside the sun's road.** |
| Level up | A set wave and the next hour, **which comes in on the wing: shearwaters cross the opening as the light turns.** |
| Game over, a new run | Everything the board called is gone; the sea's own visits go on. |

| A hard drop | Three lines | A twist |
| --- | --- | --- |
| ![hard drop](waves-overhaul/mp-drop.jpg) | ![three lines](waves-overhaul/mp-clear3.jpg) | ![twist](waves-overhaul/mp-twist.jpg) |

| Four lines, held | A perfect clear | ...and two seconds later |
| --- | --- | --- |
| ![four lines](waves-overhaul/mp-quad.jpg) | ![perfect](waves-overhaul/mp-perfect.jpg) | ![perfect, later](waves-overhaul/mp-perfect-later.jpg) |

### Modules

| Module | Owns |
| --- | --- |
| `waves-acts.js` | New. Each animal's acts as closed forms of the clock; the moments they break the surface. Three-free. |
| `waves-ambient.js` | New. The sea's own visits: which, when, every number of them. Three-free. |
| `waves-cast.js` | New. Reads the sea-life pack. |
| `waves-fauna.js` | New. Two materials for the whole cast (in the air, behind the water), one instanced mesh per kind. |
| `waves-life.js` | Rewritten. Who is in the water now: the sea's visits plus what the board called; writes the renderer's rows, hands the splashes over. |
| `waves-splash.js` | + a rolling dolphin's bow wave and breath, the whale's white water (written in metres: it is seen at a hundred), a fish's few drops. |
| `waves-hours.js` | + the sea's states. |
| `waves-core.js`, `waves-bakes.js` | + the foam-cell bake, kept for the session and baked in the worker with the noise. |

### Cost

On the CPU, measured: the whole world's update (the sea's visits, every act's pose, the rows
written for the renderer, the splashes) takes 0.010 ms a frame at High with the sea's own visits
and 0.017 ms with a lock every 0.75 s and a clear every 2 s on top (p99 0.1 ms; node, 3,600 frames,
against 0.006 ms with no sea life). On the GPU, by construction, not by a timed run (see "Not
done"). The cast is two shader programs and at most
twelve small instanced draws, each drawn only while one of its kind is there; an animal is 900 to
5,200 triangles and at most ten of a kind are drawn. The water's fragment stage reads the same
twelve textures a pixel as before (three hairline reads went, the lace and the two caustic layers
came). The foam-cell bake is 50 ms once a session at 256 px (12 ms at 128), in the worker on a
first visit. Tiers scale the sea with `life` (Minimal draws half of each pod and school) and the
lower two keep their sky-lookup mirror and no caustic net.

### Verified

- **Playground, WebGPU on the RTX at 30 fps**, every console clean: the six hours, the four seas,
  each visit, each event at two or three moments, a leap in close-up at three hours, with and
  without the board; and the **WebGL2 backend**, **Minimal**, **Low** and a **430 x 850 portrait**
  (frames below). New parameters: `visit=<name>&visitAge=<s>`, `sea=<place>`, `life=0`,
  `look=x,y,z,fov`, `eye=x,y,z`, `event=spin`.
- **Staging by numbers before pictures**: every visit's animals were projected through the
  theme's own lens in node and printed second by second (screen place and size). That found a pod
  that left the frame after four of its fifteen seconds, a far pod that never entered it and
  leaps that started behind the card, before a single capture was spent on them (#1711).
- **In the real game** (a private dev server, headless Chrome on real WebGPU, 30 fps): the theme
  pinned, a single-player run started, real key presses for a dozen hard drops, then chains, a
  twist, four lines, a perfect clear, a level and a game over through the game's own event bus.
  Two runs, no warning or error from the theme or the renderer in either. The first run found
  the forest of spouts a hard drop a second raised; the second is with the fix.
- **A second mount in the same renderer** (the playground's `setEffect`, twice): clean console,
  the animals drawn again (the pack's bodies are shared by every world; only each world's own
  instanced copies are let go).
- **Tests**: 455 in 20 suites (every `waves-*` suite, the URL catalogue, the skill's contract).
  New: `waves-acts` (every act's pose, heading and back, its surface moments), `waves-ambient`
  (the visits: never the same twice in a row, their shares, the same sea after a seek),
  `waves-cast` (the pack), `waves-events` (each event's own form, the water every kind of
  surfacing throws, the sea's states, the night glow). The suites that pinned the one generated
  dolphin were rewritten for the sea life, and the shader gate now builds the two sea-life
  materials on WGSL and GLSL at High and Minimal. They found six faults, all fixed: a
  somersaulting dolphin's back flipped half a turn as its nose passed the vertical; a leap thrown
  straight up had no back at all (the renderer would have normalised it into NaN); after a seek
  back the visit cache threw away the visit it had just made, every frame; an animal no longer
  drawn kept its last row in the buffer; a hero leap starting far out in the trough could be
  thrown back toward the wave; and a breach from the flat sea started half its sheet under the
  water. The static gates (types and their ratchet, lint ratchet, architecture fitness,
  boundaries, theme lifecycle, release gates, performance budgets, the shipped-strings gate) and
  the build pass.

| In the game: hard drops | A chain of seven | A perfect clear |
| --- | --- | --- |
| ![in game](waves-overhaul/mp-in-game-drops.jpg) | ![in game, chain](waves-overhaul/mp-in-game-chain.jpg) | ![in game, perfect](waves-overhaul/mp-in-game-perfect.jpg) |

| WebGL2 backend | Minimal | Portrait |
| --- | --- | --- |
| ![webgl2](waves-overhaul/mp-webgl2.jpg) | ![minimal](waves-overhaul/mp-minimal.jpg) | ![portrait](waves-overhaul/mp-portrait.jpg) |

### Not done, and calls that are the owner's

- **Nobody has watched it move.** Every judgement above is from stills at chosen moments: the
  pace of a ride, a spinner's spin, the whale's fall, how often the sea sends something.
- **No frame-time measurement.** Captures were kept at 30 fps at the owner's standing request;
  the cost above is by construction. No integrated GPU, no phone.
- **Portrait** shows the trough and the sun: the wall where the pods ride is out of frame, and
  leaps top out behind the card there. The acts are staged for the wide lens.
- **The theme icon** is the old picture; the roof's glow changed the look enough that it could be
  retaken.
- My own doubts, to raise if asked: a pod in the wall passes two to four metres from the eye and
  is *large* (a third of the screen wide, as a soft dark shape); the perfect clear's whale is
  closer than a whale would come to a breaking wave; the caustic net high on the wall is drawn,
  not traced; the sea's cold light under the moon is strong on a riding pod. (The flying fish,
  half a metre long so a school read from the board, were the fifth doubt: the owner had them
  taken out the next day.)

## Fourth pass: where the wave meets the sea, and the animals beside the rider (2026-11-17)

Olov, the day after the third pass landed: "the flying fishes we can remove, and we need to
improve the look and feel of the fishes and turtles swimming close by in the wave. And how can we
also improve the visuals where the wave meets the surface to the left?" Branch
`feature/waves-close-sea`.

### Where the lip lands

| Before | After |
| --- | --- |
| ![before](waves-overhaul/cs-before-landing.jpg) | ![after](waves-overhaul/cs-landing.jpg) |

**What was wrong.** The lip's edge was torn the same way all along its fall: up to 1.6 m of it
eaten into tongues. That is right where it is thrown, eight metres ahead and three metres up. But
the lens shows only the last metre and a half of the lip on the rider's left, where it has come
down (projected through the rig: its foot runs from 18 % across and 74 % down the screen to the
left edge), so *everything* the eye saw of the landed lip was inside the tears: scraps of water
hanging in the air over a flat sea, with a faint pale patch under them. Nothing met anything.

**What is there now**, three layers that are one picture:

- **The lip lands** (`waves-water.js`, `LANDING_ARC`, `LANDED_WHOLE`): the tears close over the
  last half radian of the fall, so from the touchdown back past the rider the lip is a curtain
  standing on the sea, torn only where it is still falling. Its lower two and a half metres are a
  fall of water full of air: white in the long soft strands of the fall, whole where it stands
  on the sea, with the evening sky coming through it. The burning fringe the low sun gives a torn
  edge is kept off the foot (it outlined the curtain in salmon).
- **The carpet** (same shader, one more texture read): white water on the sea along the line
  the lip lands on, whole at the line, opening into bubbles and then into threads as the flow
  carries it across the floor of the tube to the foot of the face, where the lace of the third
  pass takes it up the wall; thrown a little further out in front of the wave. It is drawn from
  the baked foam cells with walls that thicken with the heap until they meet, whole rafts here
  and there, and it comes in surges along the line. It is lit as white water under the open sky,
  not as the dim lace inside the tube.
- **The white water in the air** (`waves-whitewater.js`, new): 16 to 70 puffs by tier, each on
  a loop of its own in closed form (a held frame holds them), of three kinds: the **roll** along
  the foot of the curtain, heaving up and rolling in toward the face; the **burst** at the
  touchdown, heads of white water thrown up about as high as the eye and out in front of the
  wave; and **mist**, wide thin veils that drift back with the wind and take the sun. They are
  drawn *over* the scene, premultiplied, with the sun's glow through them added on top: the old
  "boil" here was light added to the frame, and on an evening sea as bright as itself it did
  not show at all (#1306; #1702 is the same fault in sparks).

**Every line is felt there.** `U.heave` follows the lip's throw (a clear, a chain, a set wave,
hot play), taken up in a third of a second and let go over two: the touchdown is thrown higher
and wider (over the rider's head for four lines), the roll stands taller, the carpet whitens.
This is what a plain clear has in place of the flying fish.

| The whole view (sunset, no board) | By day | Four lines |
| --- | --- | --- |
| ![wide](waves-overhaul/cs-landing-wide.jpg) | ![day](waves-overhaul/cs-landing-day.jpg) | ![clear](waves-overhaul/cs-clear.jpg) |

### The animals beside the rider

| Before | After |
| --- | --- |
| ![before](waves-overhaul/cs-before-turtle.jpg) | ![after](waves-overhaul/cs-turtle.jpg) |

Seen through the wall, an animal was its own colours dimmed toward the water's: a turtle one flat
olive, a dolphin a dark blob. Now (`waves-fauna.js`, the `under` material):

- **Light from above, through the wave.** The hour's sun less a metre of this water, falling on
  the back from above and from the open end of the tube, the water's own glow from every side,
  and a soft sheen down a wet back. The **net of light** the moving surface folds it into slides
  over the skin: two layers of the foam-cell field, bent by the swell and drawn wide and soft,
  sharp near the surface and washed out with depth.
- **Round, and behind moving glass.** A body darkens toward its outline; its outline is shifted
  a centimetre or two this way and that by the water in front of it, not at all where it breaks
  the surface (the half in the air and the half behind the water still meet).
- **The green turtle is painted**: a shell of plates (the foam cells, mirrored about the keel so
  the middle row is whole and each side answers the other, a dark seam between two, amber
  streaks through each), a hide of dark scales edged in cream on the head and flippers, a pale
  plastron. Its front flippers now fly (down and back, feathered coming up) instead of rowing,
  the rear ones steer, the head looks about. It and the manta, seen closest, have more
  triangles (3600 and 3000).
- **The manta is in the wall.** It used to pass under the flat of the trough, where the sea
  mirrors the sky at the angle the rider sees it from: nothing of it showed. A young one (2.1 to
  2.5 m across) now flies slowly back past the rider inside the wall, deeper than the pods, its
  whole shape turned to the glass. Turtles and mantas come by more often (from one of the
  sea's visits in ten to nearly one in six).
- **The flying fish are gone**: the act, the visit, the splash, the animal in the pack (rebuilt
  headless: six animals, 435 kB) and the school a clear startled.

| A pod in the wall | The manta | The wall's light |
| --- | --- | --- |
| ![riders](waves-overhaul/cs-riders.jpg) | ![manta](waves-overhaul/cs-manta.jpg) | ![wall](waves-overhaul/cs-wall.jpg) |

**The wall's own net of light** got the same treatment: its threads were the straight walls of
the cells drawn as hairlines, and read as wire loops laid on the glass. They are bent by the
water's *heights* and drawn half again as wide. (Bent by its slopes they came out as
staircases: a slope is mostly its finest octave: #1304.) The landing is #1305, the manta #1307.

### Modules and cost

`waves-whitewater.js` is new (the puffs); `waves-water.js` gained the landing, the carpet and
the fall; `waves-fauna.js` the light and the paint; `waves-spray.js` lost the additive boil
(its sheets are all the crest's plume now); `waves-acts.js`, `waves-ambient.js`,
`waves-splash.js` and `waves-world.js` lost the fish. `parts` gained `whitewater`.

The water's fragment has two more texture reads (the carpet's cells, the fall's strands) on a
material that fills the screen; the sea life's `under` fragment has up to five (plates, scales,
grain, two for the net) on a few thousand pixels. The puffs are 50 quads at High, three reads
each, large on screen only in the lower left. No frame-time measurement was run (captures at
30 fps, as before).

### Verified

- Playground, High, native WebGPU, console clean on every capture: the landing at golden hour,
  sunset, afterglow, dawn and day, with and without the board; a one-line and a four-line clear;
  a chain of seven; the turtle, a pod and the manta close and in the game view; portrait.
- WebGL2 backend (`forceWebGL=1`) and the Minimal tier: the same picture.

  ![in the game](waves-overhaul/cs-in-game.jpg)

- The real game (headless Chrome, real WebGPU, 30 fps): boot, a run, twelve hard drops, a chain
  of seven, a twist, four lines, a perfect clear, a level, game over. No warning or error names
  the theme or the renderer.
- `tests/unit/waves-*.test.js`: 16 files, among them the new `waves-whitewater.test.js` (counts
  by tier, the mix of kinds, each spread along its line, drawn over and in order, where the
  curtain is whole) and the shader gate, which builds the new material and the painted sea life
  on WGSL and GLSL.

### Not done, and calls that are the owner's

- **Nobody has watched it move**, again: how the puffs roll and how fast the carpet streams are
  judged from stills a second apart.
- The white water stands in the lower left of the wide view. In **portrait** the foam carpet
  near the eye is large (its cells are magnified); it was not retuned for that lens.
- At the height of a long chain the touchdown is a tall heap of white: spectacular, and close
  to the sun's road. If it is too much, `BURST_RISE.heave` is the one number.
- The manta in the wall is big (a fifth of the screen wide at its nearest) and passes behind the
  next-piece panel on its way; the turtle is the same size as before.

## Fifth pass: no pops, smooth turns, a livelier landing (2026-11-17, later)

Olov, after the fourth pass: "we need to keep improving where the waves meet the surface to the
left. and the drifting by turtle and fishes in the wave to the right just pops up from nowhere.
we should have no popping", and then: "when the dolphins turn it look not as smooth". Branch
`feature/waves-landing-2`.

### No animal appears or vanishes in view

**What was wrong.** A ride (a pod, a turtle, a manta in the wall) began where it was staged and
ended where its path ran out, and most of those places are in plain view: the turtle's visit began
5 to 6.5 m ahead, beside the next-piece panel, and a pod going down the line ended 5.4 m ahead.
Only rides marked `fade` came up out of the deep, and none were. A leap's run-up began 1.5 s
before it broke the surface, two metres under, where it grew out of nothing in half a second;
after it went back in it levelled out a metre under and shrank away there. The board's own leaps
(a chain's dolphins, the twist's spinner) were called 0.3 s before the breach, half a metre under
the trough.

**Now** (`waves-acts.js`, checked by projecting every act of 80 seeds of every visit at its
first and last moment through three lenses, scratch `pops.mjs`: no act is visible at either):

- A ride comes up out of the deep at any end ahead of the rider (`RIDE_SEEN`), over 3.2 s, from
  4.6 m more water than it swims with (`RIDE_EASE`, `RIDE_SINK`; the water hides everything by
  3.4 m), and sinks back the same way. An end behind the rider it still swims through.
- A leap's run-up is 2.6 s (`LEAP_LEAD`) on the curve its flight continues, so it starts five
  metres down. After it goes in it dives on out of sight (`LEAP_WAKE`, `WAKE_DIVE`).
- A leap given less time (the board calls one 1.1 s ahead now) runs the same path from the same
  depth, faster at first and easing to its own speed at the breach.

| The turtle 0.5, 1.5, 3 and 8 s into its visit |
| --- |
| ![turtle rises](waves-overhaul/l2-turtle-rises.jpg) |

### Turns without a kink

Measured as the angle the heading and the back turn through each 1/60 s frame, over every act of
40 seeds of every visit (scratch `turns.mjs`):

| | Before (main) | After |
| --- | --- | --- |
| A ride: fastest turn | 9.7 rad/s | 0.6 rad/s |
| A ride: largest jump in turn rate between two frames | 4.4 rad/s | 0.04 rad/s |
| A leap: largest jump (at the breach and the entry) | 0.38 rad/s | 0.01 rad/s (0.19 in a somersault) |

The causes were three. A ride's path was clamped at its ends, and its heading (read a moment
either side) swung round in its first and last frames. Its height on the face was a share of the
lip's reach, and that share bends where the lip lands, five metres ahead: every ride kinked as it
passed there (`row` is now a share of the closed tube's arc, one angle at every distance). And a
straight run-up met a curving flight at the breach, a curving flight a levelling wake at the
entry: the run-up is now the flight's own curve, and the dive comes on at the rate gravity was
bending the flight. The rise and sink of a ride tip its nose only a little, in proportion to how
fast it swims (`RIDE_DIVE_PITCH`; counted whole they stood a slow turtle on its nose).

### The landing, again

| Before (the fourth pass) | After |
| --- | --- |
| ![before](waves-overhaul/l2-before.jpg) | ![after](waves-overhaul/l2-after.jpg) |

- **The carpet** read as cracked ice near the eye: big even cells. Its cells are now a hand
  across, their holes are eaten ragged by the water's noise, a field of cells three times finer
  fills them with lace, and where it is heaped it is a sheet with pinholes.
- **Spray off the landing** (`createLandingSpray`, new part `landing`): drops thrown up and out
  over the sea from the landed stretch (not the last 2.4 m before the eye, where a drop is a
  blot), streaked along their flight, catching the low sun; harder while the lip throws. 96 to
  420 by tier.
- **The puffs** read as cotton: their hollows now take the water's green-blue, and their thin
  edges let the light through.

| Four lines | WebGL2, Minimal, day, moon |
| --- | --- |
| ![quad](waves-overhaul/l2-quad.jpg) | ![hours](waves-overhaul/l2-hours.jpg) |

### Verified

Playground at golden hour, day and moon, with and without the board, a four-line clear, WebGL2
and Minimal, the turtle at 0.5, 1.5, 3 and 8 s; a real-game run (no warning names the theme or the
renderer); the Waves suites (new: rides that rise and sink only at the ends the eye sees, rides
and leaps that turn without a kink, short run-ups that start out of sight, the landing spray).
Skill row #1727.

### Not done

Nobody has watched it move: smoothness was measured, not seen. The porpoising pods far out turn
at up to 3.5 rad/s at the top of each roll (no jumps); a somersault keeps a small step at the
entry.

## Known limits

- Nobody has watched it move. Every check above is a still, a console or a number; the flow,
  the pace of a stroke over the roof, the four-line hold and the dolphins' leaps were tuned
  from frames taken at chosen moments, not from play. The hold in particular (the background
  runs at a tenth of its speed for two seconds) is a strong gesture and wants a human eye.
- The wave is a tube with an eye, not a simulation: nothing breaks or closes out, and its
  shape does not change with the level (its light does: see "The hours"). A set wave is a
  swell running through fixed geometry.
- The hours are a wheel, not an almanac: the moon rises where the sun went down and turns
  back into the sun at first light, in the same place in the eye of the barrel. Between
  afterglow and moonrise the disc comes up out of the sea changing from rose to silver.
- Nobody has watched the hours turn. Each hour, each half-way blend, a level's turn and the
  clock's drift were judged from stills; whether a hundred seconds an hour is the right pace
  in play is not known, and neither is how a level's turn of the whole light in 3.4 seconds
  feels.
- Moonrise is a bright night (a blue hour with a full moon), chosen so the wave still reads
  behind the board. The stars are a hashed lattice of points, enough for the small piece of
  sky the barrel shows.
- Reflections are one bounce against an ideal pipe. The far shoulder, which is not a pipe, is
  mirrored as if it were; an animal, a drop or a stroke of colour is never mirrored.
- On screens whose card reaches from top to bottom (most laptops) a locked piece's stroke
  starts beside the card's upper left corner whatever its column; the column only shifts the
  start by a few per cent of the width. The crown falls beside the card's foot, on the side
  the column is nearer.
- A tall screen sees the eye of the barrel as a band above the card and the trough under it;
  the face and the roof are mostly out of frame. It was checked at 430 x 850 in the playground
  with a mock card, not on a phone and not with the game's own phone layout.
- With several boards on screen every board's events aim past its own card; that path is
  unit-tested only.
- Low and Minimal mirror the sky by direction instead of tracing the tube, and have no bloom,
  no shafts and no bars of light on the face.
- The animals are painted by vertex masks, not textures: a dolphin's cape and belly, a turtle's
  shell as one colour. Enough for the distance and the light they are seen in (mostly against the
  sun, or through water); up close in full light they are plain.
- An animal seen through the water is its own shape dimmed, not refracted: it does not bend with
  the ripples over it.
- A dolphin's splash far from the eye is drawn as clumps of spray bigger than real drops, so it
  reads at the distance the pod leaps; its water does not wet the face or ripple the sea beyond
  the one ring each break of the surface has always laid.
- The lint and fitness ratchets report counts below their baselines; the baselines were not
  updated here.

## November 26 visual audit

The first capture put the sunset and its reflection in the same sightline through the barrel.
That framing survived the revision. Comparing the same instant exposed where the illusion broke.

| Surface | What showed in play | Change |
| --- | --- | --- |
| Curl and water wall | The roof formed a regular arch. Repeated cell outlines covered much of the wall. | The upper sheet pitches outward with passing swells. Moving folds change its optical thickness, bend light through the roof and focus it onto the deep face. At moonrise, agitated pockets of water also catch blue plankton light. |
| Lip and whitewater | The lower lip could leave a straight seam above the trough. The landing often looked like a row of white puffs. | The lip plunges into the trough. Both surfaces sample the same rolling foam at contact. Bursts lean and break into fingers. Airborne beads carry a small bright reflection and a second highlight at their lower edge. |
| Sky and open sea | Straight cloud bands flattened the view through the opening. The glitter path had little structure across its width. | Low cumulus catches the sun along its edges while high cirrus drifts across it. Cross swells continually break up the reflection. The sun has an amber limb, the moon has surface detail, and a perfect clear briefly puts a colored corona in the spray. |
| Leaping animals | Against the sun the bottlenose lost its dorsal outline. The wet body and its landing were difficult to relate to the sea. | The Blender model has a taller, swept dorsal fin. The bank separates the fin and flukes in silhouette. Medium and higher tiers mirror the surfaced animals in the swell. A breaching humpback displaces water at both takeoff and re-entry. The six-species pack remains 435,620 bytes. |
| Events | Additional lines mostly added more light and spray to already bright whitewater. The theme missed versus attacks and several run outcomes. | Doubles split a bow wake, triples peel in three stages, and cascades skip down the wave. Attacks travel in opposite directions along the glass and cross when countered. A twist peels spray into the tube. Four lines suspend the breaking crest. A perfect clear adds the solar corona, pod and breaching whale. |
| Board and HUD | The violet well and pale caption competed with the sunset. A portrait board could cover the sun. | The solo well and ledger use deep teal with pale sea-glass edges. The next queue has its own dark backing. Pieces keep seven distinct hues. The phone camera uses the measured top of the card to frame the sun above it as its elevation changes. |

[Before and after at the same instant](waves-overhaul/november-barrel.jpg) · [Gameplay event frames](waves-overhaul/november-events.jpg) · [The live solo well](waves-overhaul/november-solo.jpg)

The six hours and four sea states still run on independent clocks. They now change the direction
of the light, cloud cover, pitch of the roof, texture of the glitter trail and color of the
whitewater. Camera movement continues to respect reduced motion. The scene uses the existing
spray and foam pools. On High their 2,472 event quads are idle until needed. The full-screen water
shader also skips expired clear bands, and the animal reflection shares the existing geometry.

The run outcomes each have their own shape on the exposed water beside the card. A top-out lets a
foam shelf slump from its middle, a respawn sends a column of rimmed air bubbles up the glass, and
the end of a run leaves a fading wake of blue plankton. Local and online versus boards that mount
after their lobby are measured again when they appear, so their events aim past the right card.
These three outcomes were checked in the playground on WebGPU and WebGL2. The board-tracking path
is unit-tested; it has not been captured in a live couch or online match.

## December 12, 2026 visual audit

The barrel silhouette, reflection path and seven piece colors worked well in the first
captures. The weak point was the view through the opening. Mist could cover the whole sky,
turning the dolphin grey and bleaching out its flukes, clouds and distant blows. The wall
had long bronze streaks and the break lost nearly all its detail in the brightest areas.

[Before](waves-overhaul/december-before.jpg) and [after](waves-overhaul/december-after.jpg)
show the same instant at 1280 × 720. Reproduce it in the Waves playground with
`?effect=waves&maxFps=30&hud=0&t=18&life=0&leap=1&hero=1&leapAge=2.6`.

| Area | Finding and change |
| --- | --- |
| Barrel and water wall | The moving shoulder now lifts between the trough and lip. Warped ripples break up the reflection. The wall transmits light in bands of changing thickness, with fine lines of focused light on the deeper face. |
| Sky and open sea | Sun and cloud edges blended into a bright haze. The disc has a graded limb, cloud banks have shaded faces and sunlit edges, and moving gaps admit shafts of light. The glitter trail breaks across small swells. Moonrise brings a cool band of stars and blue light in the foam. |
| Whitewater and spray | Mist stays near the breaking lip. Two splitting jets, shaded foam pockets and a more pronounced landing give the falling curtain depth. Highlights on the larger event drops remain visible through the hold. |
| Solo board | The wave shone through the spawn rows. The well, queue and score now share a darker teal backing. The level and score remain legible against a moving sky. The decorative reflections on the panel are static. |

The existing six hours and four sea states still turn independently. Shorter cycles of cloud
shear, light transmission, gusts and shoulder height keep a long level moving between those
changes. The hold slows the sea clock. Reduced motion removes the additional shoulder
movement and the level rays follow the reduced-flashing setting.

[Six lighting conditions](waves-overhaul/december-hours.jpg) ·
[Live solo board with staged visitors](waves-overhaul/december-solo.jpg)

### Animal staging

The [Blender review](waves-overhaul/december-models.jpg) covered all six meshes from the
side, above, below and at an angle. The rebuilt pack is 435,580 bytes. The calf shares the
bottlenose mesh. The [surface crossings](waves-overhaul/december-wildlife.jpg) and
[underwater passes](waves-overhaul/december-wall.jpg) show the animation studies during
iteration. Each label gives the visit and the time in seconds.

| Animal | What changed |
| --- | --- |
| Bottlenose | The new pectorals hang lower and the wider flukes flex about the tail stock. The animal banks over the sun, tucks its fins on descent and resumes its stroke after the tail enters. |
| Spinner | Wider, notched flukes distinguish the tail through the spin. Twists stagger takeoffs. Different bearings and heights separate the pod during long chains. Near pods cross the line of sight diagonally, with staggered rolls. |
| Humpback | A thin plume used to disappear against the horizon. A spray core now rises through the widening breath. The whale carries forward momentum through a breach and rolls its flukes broadside when sounding. |
| Manta | The ray could ride out of the top of the frame or pass behind the ledger. It rises from depth lower on the face, glides past the panel, then swims out past the camera. |
| Green turtle | A lower, slower pass keeps the shell and alternating light on its flippers in view for longer. The path eases with the same measured layout as the camera. |
| Shearwater | The flock was hard to pick out in the glare. A closer crossing, varied wingspans and clearer beats between glides frame the light. The first birds arrive earlier on a level change. |

The sea life scheduler gives a new foreground event room by skipping competing ambient leaps, whales
or wall rides at their start. Animals already in view continue their motion. The board may
still cover a wingtip or tail in passing. Portrait gives the sun and the board priority
because there is little exposed wall beside the well.

### Event review

[The 21 captured cues](waves-overhaul/december-events.jpg) show the water with the solo
layout measured and the DOM overlay omitted. Each label gives the cue and elapsed seconds.
The three clear frames include the line count.

| Cue | Response |
| --- | --- |
| Lock and hard drop | A piece-colored streak and ring mark the lock. A rested hard drop adds a falling jet and vertical spout. Rapid drops reduce the spout. |
| One, two and three lines | A single crest, a split bow wake and three delayed, gilded fronts distinguish the counts. Cascades skip across the wall. |
| Spin and twist | A short amber curl marks a spin. A clearing twist winds two opposing currents around each other and calls a spinning dolphin when the pod has room. |
| Four and back-to-back | Four blue and pearl plumes rise into the suspended break. Gold crossing crests and a travelling swell mark the repeat. |
| Perfect clear | A five-point fan and a corona precede the whale and the pod. A shorter low-sun flight starts later so the whale rolls away before the lead dolphin descends. |
| Combo and level | The opening widens with the chain. Higher chains bring an escort and staggered leaps. The level change brings a flock and a wash of sunlight through cloud gaps. |
| Incoming, outgoing and counter | Cold advancing water, retreating gold and a crossed impact show the direction of play. |
| Top-out, respawn and end | A collapsing foam shelf, rising air pockets and a fading blue wake have distinct paths. |
| Round, goal and victory | A closer whale exhales at round end. Three skipping crests lead a distant pod at the goal. Gold spray and an arch frame the victory flukes and leaps. |

[Sunset crossing](waves-overhaul/december-perfect.jpg) uses
`?effect=waves&maxFps=30&hud=0&t=23&life=0&hour=1&visit=manta&visitAge=7&event=perfect&eventAge=6.2`.

### Verification and limits

| Capture pitfall | Check |
| --- | --- |
| A clear opening in a free camera can hide a swimmer in play. | Measure the card and ledger, then project the path into the 16∶9, 16∶10 and 4∶3 solo cameras. Check the visible interval as well as a single pose. |
| The height of the sun changes the duration of a leap. | Check projected centre separation throughout the whale's rise and fall across all six hours. Space subsequent launches from the actual breach time. |
| The steep portrait view stretched the moon and could aim a wake at empty sky. | Measure the disc and corona on a plane parallel to the camera. Keep the wake short and on the water beside the well. |

Chrome DevTools captures covered WebGPU and WebGL2, High and Minimal, portrait, and a
WebGPU solo game. The playground reported no graphics validation errors. The game logged
a browser audio autoplay restriction at startup and a Windows adapter preference warning.
The scene reuses the existing foam, droplet and twelve-stroke wake pools. A saturated pool
can omit a new decorative motif while the primary water response continues.

During a [staged perfect clear in solo play](waves-overhaul/december-solo-clear.jpg),
the High WebGPU theme recorded 183 update intervals in 6.07 seconds at 1280 × 720 with
a 30 fps target. The median interval was 33.3 ms, the 95th percentile was 33.5 ms and
the longest was 37.5 ms. These are animation timestamps from the running game. There is
no comparative GPU timing result, physical phone run or live multiplayer capture for
this pass.
