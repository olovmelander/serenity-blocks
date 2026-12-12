# Supernova — the star the board feeds

The [December audit and captures](#fourth-pass--12-december-2026) show the current theme.

Implemented 2026-10-09 on `feature/supernova-masterpiece`, with Three.js 0.186.1. A from-scratch
rebuild: it replaces the earlier theme in full (a 570-line theme class on `WebGLRenderer`, 200
lines of GLSL, a noise-shaded sphere with a sprite behind it, 2,000 points for stars and a torus
per shockwave). Supernova keeps its identity — a burning red-gold star with an electric blue
edge, shockwaves on a clear, flares on a lock, pieces in the same seven colours — and everything
else is new. This document records the shipped design and what was verified. It is a reference,
not a backlog.

## The picture

A massive star burns to the left of the gameplay card. Its surface boils: giant convection
cells, granules with dark lanes between them, spots, a limb that darkens and reddens, and the
thin electric edge of its chromosphere. Streamers run out through its corona, prominences arch
off its limb and rain back, and a wind of embers leaves it. Round it hangs the nebula it has
thrown off: nested shells of filaments in the palette's three gas colours (crimson, teal and
gold at the first level), each a little larger and fainter than the one inside it, all drifting
slowly outward. A thin ring of old gas circles the star, leaning back from the line of sight.
Behind everything is the deep sky: lattices of stars and faint far clouds.

![The star at rest](supernova-captures/desktop-rest.jpg)

The gameplay card covers the middle of the frame, so the picture is built for what stays
visible: the star burns in the middle of the margin to the card's left, its shells sweep behind
the card, and the right is left to the outer filaments and the sky. Where the card leaves too
little room beside it (an upright phone), the star climbs into the sky above the card instead.

![In game](supernova-captures/desktop-ingame.jpg)

## The one idea

The star is a pressure vessel and the board feeds it. Every piece falls into it, every clear
makes it answer, a chain heats it, and four lines push it over the edge: it collapses,
detonates, and a new star kindles in the wreck.

## Event language

| Event | Response |
| --- | --- |
| Piece lock | A stream of the piece's colour tears away from the card's edge at the piece's own height, bends in toward the star and falls onto its surface. Where it lands the photosphere flashes in that colour, a ripple runs round the star from the spot, a prominence rises there in the same colour, sparks spray off the surface, and a thin ring of the colour runs out through the nebula, tinting each shell as it crosses. The patch of colour stays on the star for about ten seconds, so the star wears the last few pieces played. |
| Hard drop | The same, harder: three streams, a taller prominence, a camera kick. |
| Line clear | The cleared rows go into the star as streaks of light, and a fifth of a second later the star answers with a shock: one ring per line, a seventh of a second apart, runs out through the nebula. Every shell flares in the shock's colour as a ring crosses it and settles again, the ring round the star flares as it passes, debris flies from the whole limb and prominences are thrown up in the shock's colour. One line answers in the nebula's second colour, two in its first, three in its third. |
| Combo | The star heats. Its surface climbs from red-gold through white toward blue-white, it boils and turns faster, its corona and its rays lengthen, white cracks open along its lanes, and every step throws up a taller prominence than the last. On the ring, one more bead lights for every step of the chain (twelve in all, each five places on from the last, so a short chain is already spread round the ring). When the chain breaks the beads go out one after another and the star lets its breath go as one soft ring. A chain of eight sets the star off by itself. |
| Four lines / perfect clear | The star falls in on itself. For four tenths of a second it shrinks to a white point, the nebula's light sinks, the embers of its wind run backwards into it and the picture itself is drawn in toward it. Then it detonates: a flash that the lens answers with six spikes and a streak, three rings (the flash's white, then two of the nebula's colours), a blast wave that bends the picture as it crosses, a fireball of three ragged shells that cools from white through the nebula's colours as it grows, a spray of ejecta, and an echo that crosses the far clouds of the sky. What is left is a pulsar: a small blue-white star whose two beams sweep the nebula like a lighthouse while it swells back to a full star over about thirteen seconds. A second four-line clear within seven seconds does not detonate it again: the newborn star answers with a four-ring aftershock. |
| T-spin | The corona winds into a pinwheel and springs back, and a thin ring leaves in the chromosphere's colour. |
| Level up | The star burns a heavier element and its colours move one palette on, with a ring in the new chromosphere's colour: five palettes, cycled (hydrogen, helium, carbon, oxygen, silicon). |
| Time | The colours also turn by themselves, whatever the level: a palette holds for about half a minute, then drifts into the next over the following fifty seconds, so the whole cycle comes round in a little under seven minutes. A level change steps one palette on from wherever time has carried them. |

Combo here is the true consecutive-clear combo (one `ComboTracker` per player in
`SupernovaDirector`); the bus's `COMBO` event is cascade depth (ADR-0011). With several boards
on screen each lock leaves its own board, and the star heats to the longest chain any board is
holding.

The palette has a clock of its own (`paletteDrift` in `supernova-core.js`): the level says where
in the cycle the colours start, and the clock carries them on, one palette every eighty seconds.
A new run goes back to level 1 and keeps the clock, so the colours never snap back to the start.

![The palette turning with time on one level, and with the level](supernova-captures/palette-drift.jpg)

![Lock, clear, combo and four lines](supernova-captures/desktop-events.jpg)

![Four lines, from the fall to the pulsar](supernova-captures/detonation.jpg)

## How it is built

| File | Role |
| --- | --- |
| `supernova-core.js` | Three-free constants and maths shared by the choreography, the shaders and the tests: the geometry, the shells' life cycle, how far a front or a fireball has run, the star's size round a detonation, the five palettes, where the star sits on screen for an aspect. |
| `supernova-tsl.js` | Hashes, the baked 3D noise, the shared uniforms, the test for what hides behind the star, material and geometry helpers. |
| `supernova-sky.js` | The dome: the void, far clouds, star lattices, and a detonation's echo crossing the clouds. Since the third pass it has a frame of its own that turns: the band of far suns, bright stars with a lens's rays, far galaxies. |
| `supernova-nebula.js` | Every shell on screen (standing shells, fronts, the fireball) from one table walked by one loop. |
| `supernova-star.js` | The star on one billboard: photosphere, chromosphere, corona, what the board has written on the surface, the lens's glare and spikes. |
| `supernova-loops.js` | Prominences: ribbons along closed-form arches in the star's frame. |
| `supernova-ring.js` | The ring and its twelve beads, and (third pass) the two wider rings that stand off it along the axis. |
| `supernova-aura.js` | Third pass: one star-centred sheet with no size at rest, holding the shapes events throw round the star: jets, the corkscrew, plumes, the wave in the ring's plane, the pulsar's ripples, the crown of rays. |
| `supernova-bake.js` | Three-free CPU bakes (in a worker on a first visit): the 3D noise, and (third pass) the volume of convection cells the photosphere's granules are read from. |
| `supernova-fx.js` | Streams, sparks, the wind's embers, the pulsar's beams. |
| `supernova-world.js` | Owns the uniforms, the parts, the camera rig, the star's pose and the choreography. Shared with the playground effect, so what is iterated there ships. |
| `supernova-director.js` | Renderer-free: stages bus events per player and resolves one lock and one clear per frame. |
| `supernova-composition.js` | Three-free: reads the live card, board and HUD rects and maps board columns and rows onto the screen. |
| `supernova-post.js` | One scene pass, bloom, and one output pass. |
| `supernova-quality.js` | The six tiers. |
| `supernova-theme.js` | Lifecycle, renderer selection, settings, layout watch, GPU-loss recovery, capture flags. |

Techniques worth knowing before changing it:

- **One node renderer on both backends.** `WebGPURenderer` on WebGPU, its WebGL2 backend
  otherwise (or `?forceWebGL`). There is no `ShaderMaterial` left. Nothing uses compute: every
  stream, spark, ember and prominence is a closed-form function of the clock, so the WebGL2
  backend draws the same star.
- **The nebula is never marched.** Every shell is a sphere round the star. A view ray meets a
  sphere at two points in closed form; at each the gas is read from a pattern fixed in
  direction, and the light is weighted by how long the ray stays in the shell's skin, which is
  what draws a bubble's bright rim. A pattern fixed in direction is also why a shell keeps its
  filaments as it grows, the way a real remnant's gas does.
- **One table, one loop.** Standing shells, shock fronts and the fireball's shells are rows of
  one uniform array (five `vec4` each). The world writes the live rows each frame and packs them
  at the front; the shader loops to a uniform count. A quiet nebula pays for its standing shells
  and nothing else.
- **A front is solved, not textured.** A shock front is an even skin with a thickness. The
  light along a ray is the length of the ray inside the skin, in closed form: greatest where the
  ray grazes the skin's inner face, zero at the outer one. Cubed, it is a ring with a crisp
  outer edge, a glow that fades inward and almost nothing across its face, and it costs no read
  of the noise. The first version gave fronts the same shading as the filament shells with an
  even density; each was a filled disc, and three of them washed the frame out.
- **No outline is a circle.** The radius a ray meets is nudged by a slow field read once per
  pixel in the direction of the ray's closest approach to the star.
- **Threads are where a smooth field crosses its middle.** The 3D noise is 64³ and holds four
  smooth fields. A filament, or the dark lane between two granules, is `1 − |2n − 1|` raised to
  a power: its sharpness comes from the shader, not from the texture's resolution. Each shell's
  pattern is read from a sphere squeezed along an axis of its own, so its threads run on as long
  strands instead of closing into squiggles.
- **The surface boils without 4D noise.** The photosphere is three reads of the 3D noise at a
  point of the star's own frame (so the pattern turns with the star). The sphere those reads lie
  on is slid through the noise: every point then sees a different slice, and the pattern
  changes shape instead of sliding. The corona's streamers run outward the same way, with two
  reads half a cycle apart taking turns so the slide never has to go on for ever.
- **Detail that would shimmer is faded by its own footprint.** The noise has no mip chain. The
  finest granules and the finest threads are read only where a texel of that read is no smaller
  than a pixel (the star in the icon's lens, the outer shells), and fade out before they alias.
- **Nothing writes depth.** The sky is drawn first, the nebula over it (premultiplied, so its
  gas dims the stars behind), the star over that (its disc is opaque), every light added on
  top. Whatever must hide behind the star — the far half of the ring, the far foot of a
  prominence, an ember passing behind — tests the star's sphere in its own shader.
- **The star's size is a function, not a state.** `collapseScale(time, birth)` gives the star's
  radius round the moment of a detonation: the fall before it and the swelling after it. A
  collapse only has to write down when the flash will be.
- **Events are queued with the time they happen at** (a stream's landing, the rows' arrival,
  the flash) and applied on the frame that reaches it, as of their own moment. Nothing is
  created at event time: events write numbers into slots and preallocated pools. `seek(t)` plus
  a fixed-step replay reproduces any frame.
- **HDR, single output.** The scene is scene-linear. A max-channel knee selects what blooms (no
  MRT). One output pass does the fall and the blast ripple, the lens fringe, the calm zones on
  the card and HUD, bloom, rays dragged out of the star and a streak dragged sideways through
  it, a hue-preserving filmic curve, grade, vignette, grain and dither. An iris closes as the
  star flares so its colours survive the surge. `usesMrtScenePass()` is false.
- **No MaterialX noise.**

## Tiers

| Tier | Standing shells | Reads per crossing | Embers | Sparks | Prominences | Star lattices | Far clouds | Bloom, rays | Streak, fringe |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| Minimal | 2 | 1 | 260 | 160 | 4 | 1 | off | off | off |
| Low | 3 | 1 | 520 | 280 | 6 | 2 | on | off | off |
| Medium | 3 | 2 | 1,000 | 480 | 8 | 2 | on | on | off |
| High | 4 | 2 | 1,800 | 800 | 10 | 3 | on | on | on |
| Ultra | 5 | 3 | 2,800 | 1,200 | 10 | 3 | on | on | on |
| Extreme | 5 | 3 | 4,200 | 1,700 | 10 | 3 | on | on | on |

Every tier keeps the whole picture and every event. These are allocation budgets, not
measurements of frame rate.

## Assets

None. Everything is generated in code. No model or texture file is loaded, and Blender was not
needed: a star and its nebula are a sphere, shells and light, and what makes them read is the
shading. The earlier theme loaded no assets either.

The earlier theme's 480 lines of DOM-effect CSS (star layers, a core, a shell, rays, filaments,
pulses, bursts: all left from before it moved to WebGL) leave `public/styles/main.css`, with the
nine empty elements they styled in `index.html`; `#supernova-theme` keeps only its background
colour.

The one thing built at start-up is the noise: a 64³ texture of four fields, baked on the CPU
when the world is built (about 140 ms in Node on the development laptop once warm, 400 to 650 ms
cold on the same machine while a dozen other sessions were using it).

## Verification

- Unit tests: 167 new tests in four files (core 24; world 75; theme 49; director 19). The
  lifecycle-audit test no longer lists Supernova among the themes whose `cleanup()` wraps a
  legacy `dispose()`. With the theme-wide tests the change could touch (dual-state tripwire,
  portable renderers and context recovery, teardown regressions, registry lifecycle acceptance,
  container registry, thumbnails, mobile quality and WebGL2 validation, URL-parameter catalogue
  and its UI): 16 files, 250 tests, all passing.
- Whole suite, run once while a dozen other sessions held the machine: 750 files, 12,107 tests;
  744 files passed. Four of the six that did not pass when run alone with a long timeout
  (wall-clock limits in an Odyssey forest test, the Himalayan Peak field test, a Stellar Drift
  test and the URL-parameter catalogue's parse of the source tree). The other two fail for
  reasons this change does not touch: `odyssey-level-briefing` expects "250,000" and gets
  "250 000" from this machine's Swedish number format, and an Odyssey forest bake measured
  370 ms against its 300 ms budget on the loaded machine.
- Gates: typecheck; lint ratchet (708 errors against a baseline of 807; the new files add none,
  and the baseline was left as it is); theme lifecycle audit; dependency boundaries (1,429
  modules); architecture fitness (three metrics improved, not locked in); production build with
  the boot-closure guard; IP-string gate; Pages artifact check; release gates — all pass on the
  final tree. The palette gate fails on `main` and here for the same unrelated reason
  (Stillwater); Supernova scores 4/7 on it, which passes.
- Playground captures on WebGPU (RTX 3070 Laptop, 1445 × 813): rest; a lock and a hard drop at
  four moments; clears of one, two and three lines; held chains of six and ten; four lines at
  eight moments from the fall to eleven seconds after the flash; a T-spin; a level change; all
  five palettes; the palette at five moments of its drift on level 1 and one on level 3; Minimal, Low, Medium and Extreme; High and Low on the forced WebGL2 backend; an
  upright 390 × 844 frame at rest, in a clear and through a detonation; reduced motion. Every
  batch (6, 17, 34, 29, 12 and 6 shots) ran with no console errors or warnings. Earlier rounds were
  iterated on the WebGL2 backend under SwiftShader (no GPU needed), which is also where a 2.4:1
  frame was checked. Near-square and tablet shapes were not captured after the star's placement
  rule changed; a test holds that its disc never overlaps the solo card across 441 aspect ratios.
- In the real game (Electron, dev server, single player, themes unlocked with `?unlockAll=1`):
  the theme starts on WebGPU, aims its events at the live board, takes real hard drops from the
  keyboard and bus-injected locks, clears, a chain and four lines, survives a live quality
  change (High to Medium) and lets go of its canvas when another theme takes over; no console
  errors or warnings. The same event script ran clean on the WebGL2 backend at Low and on the
  integrated GPU at High (its only warnings were the boot theme's own, about its superseded
  start).
- The repo's lifecycle validator (`scripts/validate-all-themes.mjs --theme supernova`) passes
  against a preview of the production build: 107 checks, 0 lifecycle failures, 0 console
  errors, 0 shader pipeline failures. A first run against the dev server failed three
  theme-card checks with no console error: on the loaded machine the app's own deferred
  `switchTheme('forest')` from boot landed after the card's selection and replaced it. The run
  against the build was made after the review fixes; two cosmetic changes followed it (a
  constant in the prominences' shading and the icon file), after which the build and its gates
  were run again but the validator was not.
- A helper agent ported the theme class, the director and the composition module from the
  Galaxy precedent and wrote the tests, and its review of the world found faults the captures
  had not shown: one field serving as both the last flash and the next, so a second detonation
  while the new star was still kindling made the star jump back to full size and put the
  pulsar out; a critical chain beginning its fall before the rows of the clear that reached it
  had arrived; events decayed twice on the frame that noticed them; prominences evicting each
  other round a ring before they had lived; a row that was not a number reaching a uniform as
  NaN; the star blended across the card's corner on a 2:3 screen; the on-screen size of the
  star 3 to 10% larger than asked; frame-rate dependent pushes on the wind's clock. All are
  fixed and covered by the tests above.

Observed, not measured (whole-game frame intervals at 1445 × 813 on the RTX 3070, single runs):
median 7.6 ms at High with 90% of frames under 8.2 ms and none over 66 ms through 4,592 frames
of rest, the event script and rest again (the display is 120 Hz). A first run, taken while
other sessions held the machine, had a median of 8 ms with 15 of 1,914 frames over 66 ms during
events. On the WebGL2 backend at Low the median was 7.7 ms. As a correctness check only, the
same script on the integrated AMD GPU drew every event at High with a median of 8.3 ms and 90%
of frames under 22 ms.

Not verified: the palette's drift over minutes of real play (it was captured in the playground,
which mounts the same world, and is covered by tests; the in-game runs were shorter than the
half minute a palette holds); GPU cost per tier through the theme perf lane (ADR-0016); physical phones (the
upright frames are a desktop window with the solo layout's rules); local multiplayer, Infinity
and Odyssey layouts in a capture (their routing is unit-tested only); the icon in the running
picker and on an Odyssey level orb; sessions of several hours. `docs/theme-screenshots/supernova.png`
still shows the previous artwork (a fleet capture writes it).

## Reproduce

Run `npm run dev:playground`, then:

`/playground.html?effect=supernova&t=20&quality=High&board=1`

Add `event=lock|drop|clear|quad|twist|perfect|levelUp` with `eventAge=<s>`, and `combo=<n>`
(a held chain: it does not set the star off, whatever its length), `level=<n>`, `lines=<n>`,
`t=<s>` (the palette's clock too: `t=20` is a level's own palette, `t=62` is well into its turn
toward the next, `t=100` is the next),
`u=<0..1>`, `row=<r>`, `color=<hex>`. `locks=<n>` plays n locks first, so the star is wearing
their colours when the event fires. `demo=1` (without `t`) plays a looping script. `parts=`
draws only the named parts (`sky, nebula, beams, star, ring, loops, embers, streams, sparks`);
`falseColor=1` bands the pre-tone-map peak; `noPost=1` shows the raw scene; `forceWebGL=1` uses
the WebGL2 backend; `reduce=1` is reduced motion; `hud=0` hides the playground's panel. In the
game: `?supernovaTime=`, `?supernovaFixedDt=`, `?supernovaParts=`, `?supernovaFalseColor=1`.

The theme icon is a frame of the scene through the playground's icon lens (the camera turned
to the star and opened to 34°), four seconds after a detonation: the new star, the pulsar's
beams, the ring and the fireball's shells.

`/playground.html?effect=supernova&t=20&quality=Extreme&hud=0&icon=1&iconFov=34&event=quad&eventAge=4.6`

captured in an 813 × 813 window (the largest square this laptop's screen allows), cropped to
74% of the frame round its centre, given a colour lift (contrast 1.2, saturation 1.34,
brightness 1.06) and baked as a 512 px circle on a transparent ground. The same file is kept at
`public/assets/themes/supernova-theme-icon.png`.

## Captured previews

![The star through the icon lens](supernova-captures/star-close.jpg)

![Portrait: at rest and four lines](supernova-captures/portrait.jpg)

![Minimal, Low on WebGL2, Medium and Extreme](supernova-captures/tiers.jpg)

![Four more of the five palettes](supernova-captures/palettes.jpg)

## Second pass (2026-10-21): a remnant in layers, a star that burns, fronts that tear

The first build's nebula drew every shell in two of the three gas colours chosen per shell, so all
three colours lay over each other everywhere: from a distance a tangle of neon squiggles with no
body and no depth, like a plasma lamp. The star's surface swung so far in temperature that it
read as blotches of dark red and yellow, its blue edge as an outline drawn round the disc, and a
clear's fronts swept the frame as thick, smooth bands.
([before and after](supernova-captures/pass2-before-after.jpg))

| Part | Now |
|---|---|
| Colour | The standing shells are coloured by where they are in their life, not by their index: thrown off in the nebula's second gas colour (at the first level a teal), cooling through its third (gold) and dying in its first (crimson). Each glows in the colour of its place and, in wide patches, the next one out. The shells' colours turn through hue (`hueBlend`), never through grey, and never through green unless the palette is green itself |
| Gas | Each crossing now has a body of glowing gas (the cloud the coarse read draws, and its dense heart), so the filaments run through clouds instead of hanging in black. The threads are sharper and fewer (the crossing second family, which drew the tangle, is a third of what it was), swirled along the coarse read so they run on as long strands, and knots burn where a thread crosses a dense spot. Dark dust lanes cut the gas and dim what is behind it |
| Shell edges | The last stretch of a shell's graze fades, so its brightest band rides just inside the edge and the edge itself dissolves; a crisp rim read as a glass bubble |
| Star | The photosphere is hotter on average and swings less: plasma with darker orange lanes, the limb darkening and reddening as a real one does. The chromosphere is a fringe of spicules of uneven height round the limb (read only just off it), not an even band |
| Fronts | A front's skin is thinner, and torn: one extra read in the direction of the ray's closest approach (only while a front is live) breaks it into filaments and streamers with gaps |
| Fireball | Fire only: its shells pair the gas colours of the remnant's outer layers (with the inner colour added over the others' light it went lime) |
| Flares | A front flares a shell mostly white, a little in the shock's colour; the ring carries the colour |

### Traps met

- **Lime between teal and gold.** Two causes that looked alike: a hue blend the short way round from
  teal (≈ 196°) to gold (≈ 33°) passes through green, and a shell's gold flare added straight onto a
  teal shell reads green-white. The blend takes the long way round (through violet and rose)
  whenever the short way crosses the greens and neither colour is green; a flare is mostly white.
  New SKILL row.
- **Glass bubbles.** A thin shell weighted by its graze is brightest exactly at its edge, where the
  ray stops meeting it: a hard bright line round the bubble. Fading the graze over the last stretch
  of the cosine (`smoothstep(0, 1.3 × skin, cos)`) moves the band inside and dissolves the edge. New
  SKILL row.
- **The hue boost made the lime worse.** A chroma lift where two hues meet keeps a blend from going
  grey, and pushes a greenish blend greener: it only helps once the blend's hue is right.

### Verification

- **Unit tests:** the five Supernova files and a new shader gate, `tests/unit/supernova-shaders.test.js`
  (every material of a High and a Minimal world built for WGSL and GLSL with no warning, no NaN,
  no equal-edge smoothstep, no var read before it is assigned, and the post's output pass on both
  backends for every look): 6 files, 185 tests. Two new world tests pin the colour rules (the
  layers' order; no green on the way between two colours that are not, for every palette).
- **Lint:** these files lint clean.
- **Pictures:** rest, a lock, one to three lines, a T-spin, a chain of ten, four lines from the
  fall to the pulsar, all five palettes and one mid-turn, Minimal, Extreme, the WebGL2 backend and a
  portrait phone frame, clean consoles ([events](supernova-captures/pass2-events.jpg),
  [palettes](supernova-captures/pass2-palettes.jpg),
  [WebGL2, Minimal, portrait, Extreme](supernova-captures/pass2-backends-tiers.jpg)).
- **GPU time** (RTX 5080 Laptop, the playground's demo loop at 1920 × 1080, GPU timestamps, p50 of
  two alternating rounds against `origin/main`): High 0.59 → 0.64 ms, Minimal 0.24 → 0.27 ms; the
  frame stayed at the display's cap.
- **Not measured:** a physical phone, a weaker GPU, the perf lane (ADR-0016), real gameplay.

## Third pass (2026-11-17): a living star, a turning sky, a shape for every event

The owner asked for an audit of the whole theme and for it to be lifted to "one of the most
visually stunning themes": varied over time, a distinct effect for every event, the biggest
moments the most spectacular, smooth and readable. Built on `feature/supernova-masterpiece` in
the sibling worktree `serenity-blocks-supernova-masterpiece`.

### What the audit found

| Part | Before | Fault |
|---|---|---|
| Star | Three reads of smooth noise | Blotches of two colours at the size it has in play: "an orange ball with yellow blobs". The same star for ever: only a chain changed it |
| Sky | Three lattices of faint stars, dim far clouds | The right third of the frame (the one open column beside the HUD) was nearly empty, and nothing in the sky ever moved |
| Nebula | Shells of filaments | One texture everywhere, the same shells for the whole session; a front was a soft band twenty to thirty pixels wide (a lens's ghost more than a shock) |
| Events | Lock, one to three lines, twist, spin, back-to-back, crown, level, a chain breaking | Every one of them a ring through the nebula, told apart by colour and count. A piece a second kept the frame full of rings |
| Ejecta | Streaks in the pieces' raw colours | Read as confetti |
| Pulsar | Two hairline beams | Thin for the aftermath of the biggest moment |
| Game over | The star reset | No effect at all |
| Time | The palette turns (80 s a palette) | The only clock |

What already worked was kept and built on: the composition (the star in the open margin, the
shells behind the card), the streams a lock feeds the star with, one front a line, the beads of a
chain, the five palettes, and the collapse, flash, fireball and pulsar of four lines.

![Before, at rest](supernova-captures/pass3-before-rest.jpg)
![After, at the same moment](supernova-captures/pass3-rest.jpg)

### What changed

**The star** (`supernova-star.js`, `supernova-bake.js`). The photosphere is granulated: a second
baked volume (convection cells: 48³, 0.1 s, in the bake worker) gives every granule a hot dome and
a dark lane along each wall it shares, dragged out of true by a mid-scale smooth read so the
cells are never a honeycomb. The star is restless on a cycle of its own (`starActivity`, 232 s):
quiet, it is an even field of granules; stormy, spots open (a dark heart in a dimmer fringe), a
bright network gathers round them and its rays reach further. It is also a variable star
(`starPulse`, 41 s: it swells quickly and sinks slowly). The corona has hairlines inside its fans
and every fan a reach of its own. Every 47 s a restless star erupts by itself (`erupt`): a tongue
of plasma off the limb, a tall arch where it tore away, sparks after it. A lock's patch of colour
is a mark now, not a coat of paint (0.5 of the old dye), so a fast run of drops leaves the star
its own colour.

**The sky** (`supernova-sky.js`). It has a frame of its own that turns about the pole of the
galaxy's band (`u.skyRot`, a turn in 80 minutes: about two and a half pixels a second): the band's line stands still where the card
leaves sky (down the right of a wide frame, under a phone's card: `bandAnchor`) while its star
clouds, its dark rift and its bulge of old suns slide along it. The band is made of points (two
lattices of its own), not cloud. A few bright stars carry the four rays a lens gives a point, and
a handful of far galaxies lean across the deep field.

![The sky alone](supernova-captures/pass3-sky.jpg)

**The nebula** (`supernova-nebula.js`, `writeShells`). The remnant has a form: every shell is
thick in a belt round its waist and in the walls of two lobes and open at its poles, round the
ring's own axis (`u.axis`), which rocks slowly over seven minutes. Two wider, fainter rings
stand off the bead ring along that axis (`supernova-ring.js`): leaning, the three are an
hourglass. Every shell the star throws off is rolled anew (`rollShell`: where it reads its
pattern, how fine, how sharp, how much gas), so the nebula of the tenth minute is not the nebula
of the first, and a detonation, which hurls the shells outward, brings new ones sooner. A front
is a hairline with a faint wake: its skin is a length of its own, not a share of its radius.

**A shape for every event** (`supernova-aura.js`, one star-centred sheet with no size at rest):

| Event | Now |
|---|---|
| Lock | The stream, the flash, the ripple, the mark, the prominence. No ring: its echo is a ghost front that only breathes the colour into each shell it crosses |
| Hard drop | The three streams, and a tongue of plasma thrown straight up off the limb where the middle one lands |
| One, two, three lines | One hairline front a line. Three lines also break out along the axis: two straight beams with streaks running out behind a bright head |
| Twist | A corkscrew wound round the axis, both ways out (two strands, near turns bright, far ones dim), as the corona winds. A twist that clears nothing: a short one |
| Back-to-back | A wave in the ring's own plane: an oval that leans with the ring, where a front is a circle |
| Chain | Heat, beads, taller prominences (as before). When it breaks, the beads it lit let go of the ring and fall into the star, the last lit first |
| Four lines | Collapse, flash, fireball (as before), now with two long beams along the axis, ejecta as knots with wakes in colours tempered by the star's own fire, and a pulsar whose ripples leave it one after another in the ring's plane |
| Perfect clear | The flash, crowned with long rays in bundles of unequal reach, in the element's own colours (most of it held back under Reduce flashing) |
| Level up | The star sheds a layer: a bubble of filaments in the new element's colours swells out of it and takes its place in the nebula for ten seconds |
| Game over | The star's fire fails: it falls in with no flash and stands as a dark star (a black disc in a thin ring of bent light), the bead ring spins up round it, its wind falls back, the picture bends toward it a little. A new star kindles by itself after about ten seconds, at once on a new run |

![Three lines](supernova-captures/pass3-three-lines.jpg)
![A twist and a back-to-back, in the real game](supernova-captures/pass3-twist-b2b-ingame.jpg)
![Four lines: the pulsar](supernova-captures/pass3-pulsar.jpg)
![A perfect clear's crown](supernova-captures/pass3-crown.jpg)
![Game over](supernova-captures/pass3-game-over.jpg)

### Traps met

- **A net over a ball.** A cell volume alone reads as a golf ball. The drag by a smooth read,
  lanes of uneven width and depth, and broad swings carrying most of the temperature are what
  make it plasma (gotcha #1410).
- **A black bite out of the star.** A spot thresholded from the broadest read of the 64³ volume
  was a flat polygon with straight sides: under thirty voxels cross the disc. The field is
  ravelled by the finer reads before the threshold (gotcha #1409).
- **Zigzag ripples.** The pulsar's wisps bent by a read of the coarse noise had a corner in every
  crest; their phase is bent by a smooth function of the angle (gotcha #1728).
- **Two-tone gas went to mud.** Lighting the body of each patch in the patch's other colour (gold
  under crimson) read brown. One hue a patch stays.
- **A corona three radii long.** The first fans washed the left third of the frame in orange and
  hid the nebula; their reach was brought back to the old corona's.
- **A reflected sky.** The sky's frame was left-handed (pole = at × along): a test that it is a
  rotation caught it.
- **A star that goes off at game over.** The theme lets the chain go before it tells the world the
  run is over, so a chain at the brink began a collapse; `onGameOver` cancels it.

### Verification

- **Unit tests:** seven Supernova files, 220 tests (22 new in `tests/unit/supernova-living.test.js`:
  the clocks, the sky's turn, the shells' generations, a shape per event, the eruptions, the dark
  star and its return). Ten older tests were re-pinned for what changed on purpose (a lock draws
  no ring, a chain that breaks drops its beads, the end of a run does not reset the world, one
  more bake and one more part). With the fleet-wide theme tests (registry lifecycle, dual-state
  tripwire, URL catalogue, camera breath, Reduce flashing, the skill's contract): 13 files, 377
  tests. Typecheck, the lifecycle audit, the boundary check and ESLint on the changed files pass.
- **Pictures** (private Vite + headless Chrome, `maxFps=30`, clean consoles): rest at five
  moments of the clocks, every event at one or more moments, Minimal, Low, Medium and Extreme,
  both backends, an upright 390 × 844 frame, reduced motion, the icon lens.
- **The real game** (headless Chrome, single player, WebGPU): six real hard drops by key, then
  three lines, a twist with a back-to-back, a level change, four lines, a perfect clear and game
  over on the bus; the dark star stands at +2.8 s and a new star burns at +14 s. Console clean
  (two Steam Cloud warnings of the app's own).
- **GPU time** (RTX, playground at 1920 × 1080, `profile=1&trackTimestamp=1&maxFps=30`, the
  untouched main checkout and this branch on two servers, interleaved): High at rest 0.51 →
  0.58 ms, High through the demo loop 0.58 → 0.61 ms, Minimal at rest 0.16 → 0.20 ms (taken
  before the lean tiers' last trim, one fetch fewer on the star's disc, which was not
  re-measured). The first
  measurement was 0.63 ms at High; the sky's bright stars and galaxies and the star's corona
  were then branched out of the pixels that cannot show them (gotcha #1102).
- **Not measured:** the integrated GPU and the perf lane (ADR-0016: needs an uncapped run), a
  physical phone, local multiplayer, Infinity and Odyssey layouts in a capture, sessions of
  hours. The theme icon and `docs/theme-screenshots/supernova.png` still show the star of the
  second pass. Blender was offered and not used: everything here is a sphere, shells and light.

### Reproduce

`/playground.html?effect=supernova&t=20&quality=High&board=1&maxFps=30`, with
`event=lock|drop|clear|quad|twist|spin|b2b|perfect|crown|break|levelUp|over` and `eventAge=<s>`
(`break` needs `combo=<n>`). The clocks: `t=75` is a stormy star and `t=190` a quiet one, an
eruption stands at `t=48.5` (and every 47 s after, when the star is restless), the palettes turn
every 80 s. `parts=` now also takes `aura`.

## Fourth pass · 12 December 2026

[Before](supernova-captures/pass4-before.jpg) and [after](supernova-captures/pass4-rest.jpg)
show the same 1280 × 720 frame at 20 seconds on High. The left side carries the star, the centre
leaves room for the well and the far right now has its own depth cue.

![Solo play after three hard drops](supernova-captures/pass4-game.jpg)

### Audit and changes

| Area | Finding | Change |
| --- | --- | --- |
| Photosphere | A uniform rim, regular cell walls and a bright veil made the star look flat. | Enlarged the star where the layout allows. Hot veins cross the convection cells. Darker lanes and a broken fringe keep surface detail visible through the glow. |
| Corona and plasma | Rays fanned out evenly. Small arches often overlapped. | Two wandering magnetic poles comb the wind into unequal, curving fans. Taller arches alternate with shorter ones around the limb. Hot strands rise, sway and drain toward the feet. |
| Gas and depth | Filaments blended together. Some transitions left the star looking muddy. | Shear changes with latitude. Near dust shades distant shells. Split ridges and finer threads separate folds of gas. The flame follows a hue transition between elements. |
| Sky | The far field had few landmarks. Colour fringing split bright points near the edge. | Backlit dust lanes and inclined spirals move with the sky. The spirals vary in tilt and arm count. A pixel cap on colour separation keeps distant stars sharp. |
| Light and motion | Bloom filled the hottest details. The surface and nebula sometimes seemed to move in unison. | Reduced glare over bright pixels. Different periods vary wind and shear independently of the five palettes. Both slow down under reduced motion. |
| Board and UI | The two warm pieces could look alike. The queue and well had little connection to the palette. | Increased hue separation and trimmed piece glow, pulsing and trails. The ordinary solo well has violet walls and warm labels. Mode and danger cues keep their colours. The icon now comes from the same shader. |

The star, gas shells and arcs stay procedural so a piece can dye the moving surface exactly
where it lands. The [portrait rendering](supernova-captures/pass4-portrait.jpg) puts the star
above the play area. A [seven-clear chain](supernova-captures/pass4-combo.jpg) shows how the
temperature and ring change as the player builds a combo.

### Events

![Eighteen event captures](supernova-captures/pass4-events.jpg)

- A lock had a square leading edge. The new tapered stream curls around a bright point.
  A hard drop brings two additional streams and a plume with separate fibres.
- The single's shock breaks into bright knots. A double spreads two wings. A triple launches
  jets with moving compression bands and bowed tips. Cascades add spiral arms up to seven.
- A spin without a clear skims around the star. A twist with lines braids two colours out of
  the poles. A back-to-back sends a bright edge and a chasing wave along the tilted ring.
- Hot threads connect combo beads. A break pulls them inward, and releasing a critical chain
  can detonate the star. A level change opens eight petals in the incoming palette.
- Four lines draw the rays inward, then throw out the colours the player fed the star.
  A second four during recovery re-energises the remnant. Previously a perfect clear could miss
  its crown when both notifications arrived together. The [crown](supernova-captures/pass4-perfect.jpg)
  now works on the same frame, during collapse and during recovery. The [solo stress capture](supernova-captures/pass4-game-crown.jpg)
  fires it with a stack still on screen to check the ghost, next piece and figures.
- [Game over](supernova-captures/pass4-over.jpg) bends a glowing accretion disc around the
  silhouette. Existing plumes fade with the star, even when an eruption has just begun.

### Reproducing the captures

Use `npm run dev:playground` and open
`/playground.html?effect=supernova&quality=High&maxFps=30&t=20`. Add one of the following
queries with an ampersand. For live playback, remove `t` and add `demo=1`.

| Capture | Query |
| --- | --- |
| Skimming arcs and polar braid | `event=spin&eventAge=0.5` or `event=twist&eventAge=0.81` |
| Fourth cascade wave | `event=cascade&eventAge=0.75` |
| Combo and critical release | `event=combo&combo=5&eventAge=0.82` or `event=break&combo=8&eventAge=1.38` |
| Second four during recovery | `event=aftershock&eventAge=0.81` |
| Immediate perfect clear | `event=perfect&eventAge=1.65` |
| Collapse during an eruption | Replace the time with `t=50&event=over&eventAge=2.6` |
| Picker icon | Square 768 px, `quality=Ultra&t=12&icon=1&iconFov=25&event=clear&lines=1&eventAge=1.6`, baked to a 512 px disc |

### Verification

Chrome DevTools MCP captured the isolated playground after readiness on WebGPU and WebGL2,
with all six quality tiers sampled across the two backends. In the actual solo game three
keyboard hard drops produced nine streams and nine impacts. The perfect-clear check called the
world's event handler directly. No GPU validation errors appeared. A separate shader test
builds the materials on both backends. Screenshots also caught a numeric issue that compiled
cleanly. The displaced gas ridge could become negative before a fractional power, producing
white patches. Its base now has a zero floor.

The aura still uses one draw, collapsed at rest. Short effects now bound the area it covers.
The spin uses 2.75 star radii on either side while the crown can use 18. The perfect-clear
image stayed byte-identical across this change. Fine gas sampling runs only on sufficiently
large, visible shells at High and above.

The final warmed playground demo at 1600 × 900 on High, WebGPU on NVIDIA Blackwell, used
`profile=1&trackTimestamp=1&maxFps=30`. Across 1,169 frame intervals, the median was 33.3 ms,
the 95th percentile 34.5 ms and the maximum 40.1 ms. The 39 GPU timestamps measured 0.55 ms
at the median and 0.71 ms at the 95th percentile. An earlier run had an isolated 815 ms frame
gap that did not recur in this sample. Its cause is unknown. These capped observations cover
one desktop. Integrated GPUs, physical phones, sustained play and uncapped frame rates remain
unmeasured in this pass.
