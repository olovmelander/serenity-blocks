# Shifting Sands — visual overhaul (2026-10)

Status: **Reference** (shipped design + evidence). Replaces the 2025 theme (dune
heightmap + compute smoke + MRT bloom) entirely; there is no earlier design doc to supersede.

Evidence (before/after captures, event beats, perf cells):
[reports/theme-perf-shifting-sands/](../reports/theme-perf-shifting-sands/) and the screenshots
listed in §9.

## 1. What changed and why

The old theme read as a lumpy orange noise field under a flat red sky:

- **Shape.** The dunes were three octaves of Perlin noise with an `abs()` ridge — no slip faces,
  no crests, no wind direction. Grey "worm scar" blotches crawled across the foreground.
- **Light.** One flat diffuse term from a light that matched neither "moon" sprite; no cast
  shadows, no sky fill, so shadow sides were the same brown as the lit sides. ACES pushed the
  whole frame toward red-orange.
- **The worm** was a terrain displacement and a cloud of billboards; nothing in the frame was
  ever a worm.
- **Runtime.** Three compute dispatches per frame (worm path, glitter, smoke), `THREE.Points`
  glitter that WebGPU draws at 1 px, ~380 large smoke billboards (heavy overdraw on a 1.1 ms GPU
  frame), a fullscreen "blue glow" quad, and a new `PointsMaterial` minted on every line clear
  (a pipeline compile on gameplay). The loop used `setAnimationLoop`, bypassing the target-FPS
  cap, so it rendered every vsync (120+ Hz) at 1.1 ms each.

The rewrite is built around one picture: **a twin-sun dusk over the dune sea.** The suns hang low over
the far erg on the left; the dune ridges between the camera and the suns burn along their crests;
the worm breaches there, a black arch against the light. On the right the Sentinel, a
monumental sandstone butte, takes the low sun on its flank under two pale moons. The board is the
**drum**: every lock sends a ring of lifted sand across the erg, clears throw up geysers of dust, and a
Quad calls the worm.

**Naming (2026-10-20).** The theme evokes a twin-sun desert with a giant worm; it names nothing
from anyone else's fiction. No world, creature, substance or device names from a third-party
franchise anywhere: not in code, identifiers, comments, tests or these docs, not only in player
copy. The repo is public, and a design note that names another franchise's world reads as intent
even when no player sees it. `npm run check:ip-strings` scans the whole tracked tree for such
names and fails the build on any of them.

## 2. Architecture

| Module | Role |
|---|---|
| `shifting-sands-theme.js` | BaseTheme lifecycle; `WebGPURenderer` on both backends (WebGPU → WebGL2, `antialias:false, depth:false`); GPU-loss recovery (`registerGpuSurface`, one WebGL2 retry); settings (quality rebuild, renderScale → pixel ratio, reduced motion, `backgroundComboEffects`, `pieceLockRipple`); pointer parallax; the board/HUD rects that feed the post's calm zones (read inside the frame loop at 0, +0.5 and +1.5 s after a trigger — scene build, resize, resume, mode start/stop, game over — no observers, no polling); `safeAnimate` loop under the target-FPS cap; capture flags. No raw `resize` listener (ThemeManager funnel + `VIEWPORT_RESIZED`). |
| `shifting-sands-world.js` | `ShiftingSandsWorld`: builds every element, owns the shared uniforms, the camera rig, the event choreography and the level dusk. Shared with the playground effect. |
| `shifting-sands-composition.js` | The rest rig (Hor+ 50° lens, horizontal FOV capped at 100°), the authored directions (suns, moons, Sentinel, wind, breach sites), the DOM rect reader. |
| `shifting-sands-terrain.js` | `DuneField` (CPU dune function), the polar-grid bake, the sand material. |
| `shifting-sands-sky.js` | The opaque sky dome: gradient, Mie glow, crepuscular rays, cirrus, twin suns, moons, stars. |
| `shifting-sands-rocks.js` | The Sentinel, its spires, the left outcrops and the Rampart escarpment — one merged mesh, one material. |
| `shifting-sands-worm.js` | The worm tube (vertex-animated on the breach path, one instance per worm slot) and the `WormDirector`: where a worm may breach, when, and every mark it leaves, closed-form from the sign to the last settling dust. |
| `shifting-sands-fx.js` | Worm sand (cascade, spray, burst, churn, surge, slump), gold motes, spindrift, dust geysers — four instanced systems. |
| `shifting-sands-post.js` | One `RenderPipeline`: scene pass → soft-knee bloom (Medium+) → one output pass. |
| `shifting-sands-tsl.js` | Shared TSL helpers (all `setLayout`-wrapped), the value-noise texture, the one atmosphere. |

Playground: `playground.html?effect=shifting-sands` mounts the same world and post
(`quality=`, `board=1`, `event=lock|combo|clear|quad|levelUp&eventAge=…`, `dusk=0..1`,
`parts=dunes,sky,rocks,worm,fx`, `falseColor=1`, `noPost=1`, `rays=`, `bloom=`, `icon=1`; for the
worm: `breach=1` makes `?t=` count from the idle worm breaking the sand, `cycle=<n>` picks the
cycle, `wormAz/wormDist/wormHeading/wormLeap/wormR` hold it at a site, `follow=1` aims a tight
lens at it — `followFoot=up|down`, `followLift=<units>` — and
`window.__PLAYGROUND__.diagnostics()` reports where and when the worms are).
In game: `?shiftingSandsTime=<s>` freezes a deterministic frame, `?shiftingSandsFixedDt=<ms>`,
`?shiftingSandsParts=…`, `?shiftingSandsFalseColor=1`, `?forceWebGL=1`.

**Everything that moves is closed-form** in the world clock plus event timestamps (worm path,
grains, motes, spindrift, dust geysers, drum rings): frame-rate independent, seekable, and
nothing is created at event time — every event is a uniform write into a pooled slot (unit-tested:
the scene graph is identical before and after a burst of events).

## 3. Composition

- **Lens:** 50° vertical, Hor+, horizontal FOV capped at 100°. The rest camera stands 36 units
  above the local sand, pitched −4.4°: the far horizon sits just above centre, so both side zones
  hold sky above and erg below.
- **Left zone (contre-jour):** sun A (ember gold, Ø 3.5°) at az −30.5°/el 4.6°, sun B (white gold,
  Ø 1.4°) at az −23.5°/el 11.2°.
- **The worm has no fixed place** (§4, *Worm director*): it breaches anywhere in the erg that is
  in view. In front of the suns it is a black arch against the light; elsewhere it is side-lit, and
  its sand is shaded to read in any light.
- **Right zone (side light):** the Sentinel at az +30.5°, 2350 units out (430 tall, a talus
  pedestal under a fluted cliff and a pale caprock), clear of the stats HUD; two spires; the
  moons above it at az +31°/+38.5°.
- **Below the card:** the near dune slope, ripples, glitter; the drum rings cross it.
- Unit-tested at 4:3, 16:10, 16:9, 1600×769 and 21:9: suns left of the card and above the
  horizon, moons and Sentinel right of it, and — over forty idle cycles per aspect — both feet of
  every breach on screen and beside the card and the HUD.

## 4. Elements

- **Dunes.** A rolling draa swell under transverse barchanoid ridges: gentle windward slope, razor
  crest, slip face at the angle of repose (34°, unit-tested), crests warped into sinuous lines and
  broken into crescents whose horns run downwind, plus a weaker cross-dune set. The wind blows from
  the camera toward the suns, so the windward slopes face the viewer and take the low light at
  grazing angles. The far field relaxes into a hazy plain (no aliasing at the horizon).
- **The bake (once, CPU).** A polar grid around the camera's foot (columns uniform in azimuth, rows
  geometric in distance: uniform vertex density on screen). Per vertex: height, the ridge phase
  `u` and its gradient, the ridge amplitude, the gradient of everything else, the tangent of the
  horizon toward the suns (one geometric march on a sub-grid, bilinearly filled; formations join
  it as solids, so the Sentinel throws a long shadow), and a rust-stain mask.
- **Sand, per pixel.** The ridge slope is re-evaluated *exactly* from the interpolated phase, so
  every crest is razor sharp at any distance (anti-aliased by the phase footprint). Both suns'
  cast shadows come from the horizon tangent; the suns sit ~6° apart in elevation, so slopes whose
  horizon falls between them are lit by the companion alone — **coloured double shadows**. Because
  the bake stores tangents (not visibility), lowering the suns at dusk lengthens every shadow for
  free. Lifted Lambert (Journey), violet sky fill, warm bounce, horizon fill on sun-facing slopes,
  backlit forward-scatter sheen and specular, the contre-jour crest glow, wind ripples (bending,
  spacing that breathes, faded by footprint, off the slip faces, shaded in their troughs so they
  read inside a shadow too), grain glitter (sub-pixel dots on random facets), rust stains, sheets
  of blowing sand streaming downwind, the drum rings, and the shared aerial perspective (distance
  + analytic height fog, coloured by the sky, thickened and thinned by drifting dust banks).
- **Sky.** Hot apricot horizon toward the suns → dusty rose away → violet → deep blue zenith; Mie
  glow of both suns; faint crepuscular rays; cirrus in wisps gathered into drifts, lit gold-pink
  from below; two thin dust bars low over the suns' bearing; the twin suns (an ember disc whose
  heart whitens to gold-cream and whose rim melts into its glow, and a white-hot companion) with
  coronae; two moons (shaded spheres, crescent toward the suns, veiled by the haze); stars that
  surface as the dusk deepens. Drawn after the opaque world so early-z skips every covered pixel.
- **Formations.** Deformed lathes with closed-form radius (talus flare, cliff taper, irregular
  strata ledges, rain flutes, clefts, a caprock lip, a slight twist to the crown). Strata bands by
  height (shale base, red cliff, pale beds, pale caprock), desert varnish streaks, sand on ledges,
  the twin-sun light, sky fill, a backlit rim and aerial perspective. The Rampart escarpment
  on the far horizon is the last depth layer; the suns set toward it.
- **The worm.** One tube mesh animated entirely in the vertex shader on a half-ellipse breach
  path; the body follows the head's own path. Annular plates, a fuller neck, a long taper to a
  pointed tail, and a maw that peels open from a closed dome into a flared bell as the worm rears
  and closes as it dives. The inside (the body's back faces, the cap's front faces: its rings wind
  the other way) is ember flesh in wet folds with staggered rows of teeth on the lip and down the
  throat. Dusty grey-ochre hide in plates of their own tones, a pleated lip, sand on its back, a
  backlit rim on the true silhouette only. Whatever is
  below the sand is hidden by the opaque dunes. The mesh is instanced once per worm slot (two: the
  idle worm and the summoned one), each instance reading its slot's path.
- **Where it breaches.** Anywhere in the visible erg. Each breach draws an azimuth inside the
  lens, a distance (760–3300 units; far worms are scaled up so the arch still reads), a travel
  direction (either way across the view, leaning toward or away from the camera) and an arch
  between a tall hoop and a long low leap — so where it comes up, where it goes down and how far
  apart those are all change every time. Idle breaches also start up to 9 s late, so the worm does
  not keep time. A draw is rejected if a foot of the arch is off screen or nearer than 560 units,
  in or behind the rock, behind a board or the HUD (the theme hands the director the same layout
  rects the post's calm zones use; the free stretches of view are drawn by width, so the strip
  right of the HUD gets its share), or out of the camera's sight behind a dune (a sightline march
  on the CPU field). Captures replay one reference sequence; in play each session draws its own.
- **Seated on the real sand.** The erg is not flat, so the two *feet* of the arch are solved
  against it: the angles where the centre line crosses the dune surface, with the sand height and
  slope there. Everything the worm does to the ground happens at those points.
- **The wells.** The sand around each foot is displaced in the dune shader: it domes over the
  rising maw, bursts into a lobed rim, slumps when the tail has passed and leaves a crater that
  fills. The grid carries the height, but the slope is evaluated per pixel (like the ridges), so
  the rim catches the low sun even where the grid is coarse; churned sand loses its ripples and
  glitter and shows rays of thrown sand until the scar fades. Each breach also sends one ground
  wave out from the eruption and one from the strike (the drum ring, in two reserved slots).
- **Worm director.** Idle cycles every 52 s: the worm sign (a travelling mound with a collapsing
  wake) races in for 13 s, the worm breaches, and after the tail has gone under the sand **settles
  for 9 s** — the wells collapse and fill, the dust drifts off, and the sign travels on from the
  dive. Every envelope is continuous and reaches zero inside the settle; the body is only shown or hidden
  while all of it is under the sand. The **summoned breach** (a Quad) is a larger, closer worm
  1.6 s later, heralded by a great dust geyser where it will come up. It has its own slot, so it
  never cuts the idle worm short — the two rise in different parts of the erg — and a summons
  that lands before an idle sign has begun keeps that cycle quiet. A second Quad is refused only
  while the last summoned worm is still above the sand; if its dust is still settling, that fades
  over 0.9 s under the new sign. Closed-form in time and the summons timestamps (unit-tested,
  including a frame-by-frame test that nothing on the sand ever jumps).
- **Worm sand.** Six kinds of grain in one instanced draw, each reading its age off the worm's
  path clock (so the sand outlives the body and thins away on its own; nothing is switched off):
  the **cascade** pouring off the body in the air; the **burst**, a crown of sand thrown up where
  the maw erupts and where it strikes (the strike's is thrown on ahead, with the worm's momentum);
  the **spray** flung from a foot while the body runs through it; **churn**, dust boiling round
  the foot; the **surge**, a low wall of dust racing out along the sand from the eruption and the
  strike; and the **slump**, the column of dust the hole breathes out as it falls in behind the
  tail. Grains are fine streaks with a few clods, floored at 1.5 px; billows are lumpy, tear as
  they age and thin to nothing at the sand they stand on (the local slope of each foot is a
  uniform), so the dunes never cut them along a line. Dust carries a diffuse share of the sunlight
  as well as forward scatter, so it reads away from the suns too.
- **Glitter and dust.** Gold motes drifting with the wind, flashing in forward scatter toward the
  suns (pixel-floored; a blue fringe at deep dusk and high combos); spindrift veils seated on real
  crest points found on the CPU field; dust geysers.

## 5. Event language

| Event | Response |
|---|---|
| Piece lock | **Drum beat:** a golden ring of lifted sand (and a low swell in the geometry) runs out across the erg from just beyond the foot of the board (≤ one per 120 ms; 4 pooled slots). Respects `pieceLockRipple`. |
| Combo c ≥ 2 | The gold glows (motes brighten, the blue fringe surfaces) and the wind rises. |
| Line clear (1–3) | n dust geysers in the side zones (alternating sites), a gust (spindrift and blowing-sand sheets surge), a sun flare, a warm flash. |
| Quad | The worm is summoned: the sign races in, the ground trembles (a fine tremor, never a shake), a great dust geyser erupts where it will break the surface, and the worm rears out of the dust — somewhere new each time, beside the idle worm if one is up. If the last summoned worm is still above the sand, three strong dust geysers answer instead. |
| Level up | The dusk deepens (persistent, eased): every atmosphere colour slides toward its dusk value and both suns sink, lengthening every shadow; stars and moons strengthen. Game over / new game returns to golden hour. |

All reactions are gated on `isActive && !isPaused && backgroundComboEffects`; reduced motion stills
the camera rig (no breathing, no tremor, no pointer parallax) but keeps the events.

## 6. Post and grade

One scene pass (HalfFloat; MSAA only on Ultra/Extreme), bloom at Medium+ with a **max-channel
soft-knee prefilter** over 4 taps and a **hue-preserving clamp** (a per-channel clamp turned the
ember sun yellow and the glare olive over dark silhouettes), threshold 2.1 so only the sun discs,
coronae, glints and gold glow bloom, 4 mips (tight glare). One output pass:

heat haze (a shimmer band on the far erg, strongest toward the suns; one noise fetch) → calm zones
(what shows through the translucent board card and HUD is soft-clipped, its bloom attenuated; eased
in/out as the board appears and leaves) → bloom → **occluded crepuscular shafts** (the sharp scene marched toward the
primary sun, gathering only over-bright sky within 0.13 screen heights of it, jittered per pixel,
weighted by the depth of lit air in front of the pixel — so crests, the butte and the worm cut real
dark shafts and stay silhouettes) → an analytic sun flare (soft anamorphic streak + veil, gated by
visibility) → **desert filmic** tone map (hue-preserving shoulder; only values past about 4, the
suns' hearts and the glints, roll to a warm white) → split tone (violet-teal shadows, amber
highlights), gentle saturation and mid contrast → vignette → sRGB → grain on the dark floor (High+)
→ triangular dither. `?shiftingSandsFalseColor=1` bands the pre-tone-map max channel.

## 7. Tiers

| | Minimal | Low | Medium | High | Ultra | Extreme |
|---|---|---|---|---|---|---|
| Terrain grid (rows × cols) | 150×128 | 190×160 | 240×208 | 300×256 | 360×320 | 420×384 |
| Shadow sub-grid stride / steps | 4 / 14 | 4 / 16 | 3 / 18 | 3 / 20 | 2 / 20 | 2 / 22 |
| Ripples + glitter | – | ✓ | ✓ | ✓ | ✓ | ✓ |
| Clouds / stars | – / – | ✓ / – | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ |
| Rock detail | 0.5 | 0.65 | 0.8 | 1 | 1 | 1 |
| Worm sand (per worm) / motes / spindrift / blow per slot | 0 / 300 / 0 / 60 | 520 / 600 / 24 / 110 | 960 / 1000 / 48 / 160 | 1500 / 1500 / 72 / 220 | 2000 / 2200 / 96 / 280 | 2600 / 3000 / 120 / 340 |
| Bloom (strength @ scale) | – | – | 0.42 @ 0.25 | 0.45 @ 0.33 | 0.46 @ 0.375 | 0.48 @ 0.4 |
| Shaft taps / heat haze / grain | – | – | 5 / ✓ / – | 8 / ✓ / ✓ | 8 / ✓ / ✓ | 10 / ✓ / ✓ |
| Scene MSAA | 0 | 0 | 0 | 0 | 4 | 4 |
| Pixel-ratio cap | 0.75 | 0.9 | 1.0 | 1.25 | 1.5 | 1.75 |

Dormant pools (worm sand between breaches, dust geysers with no live slot) draw a single
degenerate instance, so their pipelines compile with the first frame and cost nothing at rest. The
worm-sand counts are instances, not fill: about a quarter of a pool is billows, and a slot whose
worm is under the sand collapses to zero area. At rest the dune shader pays for one distance test
per well per pixel (the well body is branched over) and two more ground-wave slots.

## 8. Performance

Instrument: the theme perf lane (`scripts/validate-all-themes.mjs --perf`, production builds served
by `vite preview`), High, WebGPU on the RTX, 1600×769-class window, DPR 1 (renderer ratio 1.0 in
every cell), `--perf-idle-ms 10000 --perf-settle-ms 12000`, arms interleaved, a sampler polling for
contending GPU/CPU jobs every 2 s (another project's Playwright SwiftShader tests and another
session's Odyssey captures ran on and off all evening): **contended runs are discarded**. Cells in
[reports/theme-perf-shifting-sands/](../reports/theme-perf-shifting-sands/) (`final/` = the clean
cells below; `early/` = the first n=1 look).

| | Old theme (`before-1`, `before-2`) | New, DOM-polling layout watch (`cur-2`) | New, trigger-based layout reads (`nolayout-1`) |
|---|---|---|---|
| Lane frames in 10 s | 1229 / 1253 | **920** | 1306 |
| Wall p50 / p95 | 7.7 / 11.7, 7.6 / 9.4 ms | 8.1 / **16.9** ms | 7.6 / **8.3** ms |
| Frames over 16.7 ms | 5 / 10 | **50** | **0** |
| CPU submit p50 / p95 | 1.7 / 2.7, 1.6 / 2.5 ms | 2.3 / 3.0 ms | **1.4 / 1.7 ms** |
| GPU p50 / p95 (per rendered frame) | 1.114 / 1.245 ms | 0.721 / 0.983 ms | 0.918 / 2.49 ms ¹ |
| Draws / triangles | 28 / 80k | 19 / 244k | 19 / 244k |
| Pipelines | 18 | 15 | 15 |
| Switch wall / first frame GPU-complete | 269–358 / 2454–2661 ms | 361 / 2521 ms | 349 / 2566 ms |
| Heap p50 | 36.5–36.7 MB | 44.1 MB | 44.2 MB |

¹ This window included an idle worm breach (plumes are the heaviest overdraw in the theme). After
these cells the final build trimmed exactly that path: the shaft march is confined to the sun's
neighbourhood (it had been running eight full-resolution taps on nearly every pixel), the heat-haze
noise fetch only runs inside its horizon band, and the plume share and size dropped.

What the cells show:

- **The layout watch was the regression.** A ResizeObserver plus a 1 s DOM poll
  (`getBoundingClientRect`/`getComputedStyle` against the hub's continuously animating DOM) cost ~30 %
  of the lane's frames and 0.9 ms of CPU per submit. The shipped theme reads the rects inside its
  frame loop only after real triggers (Parhelion's model), and the variant with no watch is smoother
  than the old theme on every wall metric: 0 frames over budget, wall p95 8.3 ms, CPU submit −15 %.
- **GPU per rendered frame is lower** (p50 0.72–0.92 vs 1.11 ms) while drawing 3× the triangles,
  with 9 fewer draws and 3 fewer pipelines. The old theme also bypassed the target-FPS cap
  (`renderer.setAnimationLoop`), so it rendered at the display rate; the new one renders through
  `safeAnimate` at the player's target rate — at a 60 fps target on this 120+ Hz panel that is
  roughly half as many frames, so total GPU time per second falls by well over half.
- **Switch and first frame are unchanged within run-to-run noise** (the CPU dune bake replaces the
  old CPU Perlin mesh and compute setup); heap is ~8 MB higher (the baked terrain attributes).

Open: a clean n=3 interleaved lane on the final build (`ab/`, started, then stopped by contention
before a clean pair landed). Re-run on a quiet machine before a release claim:
`node scripts/validate-all-themes.mjs --perf --theme shifting-sands --skip-build --perf-idle-ms 10000 --perf-settle-ms 12000`.

## 9. Validation

- Playground (WebGPU and `forceWebGL=1`) at 1600×900: rest, deep dusk, lock ring, 2/3-line dust
  geysers, idle breach across the suns, the summoned Quad breach (with and without the board mock),
  Low tier, no-post and false-colour views. Zero console errors or WebGPU validation messages.
- In game: `scripts/capture-theme-screenshots.mjs --theme=shifting-sands` PASS (0 lifecycle
  failures, 0 console errors); `docs/theme-screenshots/shifting-sands.png` refreshed.
- Unit tests (51): `tests/unit/shifting-sands-{composition,terrain,worm,world}.test.js` —
  composition at five aspects, lens cap, DOM rect reads, ridge profile and angle of repose, field
  determinism, bake integrity, Sentinel shadow in the bake, breach path geometry and feet solved on
  uneven sand, director closed-form timing, **nothing on the sand jumps in a frame** (every mark
  stepped at 120 Hz through whole breaches; the body appears and vanishes only under the sand),
  sites spread over the erg and clear of boards, HUD, rock and hidden ground, summons rules (never
  cuts the idle worm, quiet cycle, re-summons fade), nothing created at event time, the sand
  outliving the worm, dusk, drum rate limit.
- **Worm pass (2026-10-05):** playground on WebGPU and `forceWebGL=1`, High and Low — eruption,
  arch, strike, tail under, collapse and settle from the game lens, from a tight lens and looking
  down into both wells; a Quad during an idle breach (both worms up); zero console messages.
  Real game on the dev server: `scripts/validate-all-themes.mjs --theme shifting-sands` PASS, the
  live layout reaching the director (free zones left of the board and right of the HUD) and a
  breach captured in play. **Not re-measured:** frame cost. The machine was shared with other GPU
  jobs and an empty scene swung between 6 and 48 ms at p95, so no number from that session is
  admissible; §8 predates this pass.
- Gates run locally: lint (0 problems in the theme; repo ratchet 1281 < 1336), typecheck, theme
  lifecycle audit, dependency boundaries, palette gate (0/7 for this palette), IP strings,
  architecture fitness (resize listeners 50 < 51).

## 10. Follow-ups

- Re-run the perf lane (§8) on a quiet machine: the worm pass added instances (vertex work) and a
  two-worm case, and its fill has not been measured on the integrated or phone GPUs.
- The theme icon was framed on the old fixed breach. `icon=1` now holds a worm at that site
  (az −27°, 1350 units, heading −118°); re-capture with `breach=1&t=<s>` if the icon is refreshed.
- The CPU dune bake (~tens of ms on the main thread at High) could move to a worker if a switch
  profile ever shows it.
- A composition solver (as in Chromadelic) could shift the Sentinel/breach azimuths for very narrow
  aspects; today they are authored for 4:3–21:9 and unit-tested there.

## 11. Dusk pass (2026-10-21)

`feature/shifting-sands-pass`. A pass on the light, the air and the worm; the composition, the
director, the events and the tiers are unchanged. Before/after captures (playground, High, WebGPU,
1600×900, `t=8` unless noted) in [shifting-sands-overhaul/](shifting-sands-overhaul/):
`pass-{before,after}-rest`, `-dusk` (`dusk=1`), `-suns`, `-crest` and `-ripples` (crops of the rest
frame), `-maw-open` and `-maw-closing` (`breach=1&t=2.4|5.5&follow=1`), and `pass-ingame` (the real
game, single player, High).

| | Before | Why | After |
|---|---|---|---|
| **The ember sun** | A flat cream disc ("biscuit") | The disc took the shared sun light, whose green (0.38 linear) is right for lit sand and far too pale for a disc; the filmic curve whitened anything past 1.6 by up to 75 %; the sky round the disc sat at the same tone-curve shoulder (false colour: 1.0–2.5) | The disc has its own colours, heart (1, 0.62, 0.2) to rim (1, 0.4, 0.09), with per-channel limb darkening. Its heart passes the whitening point (now 4 → 24, toward a warm white) and reads gold-cream; its rim is the glow's own hue, so it melts into it instead of outlining a bubble. The lower limb is reddened and dimmed, the disc squashed 3.5 % by refraction, and at deep dusk it dims and reddens. The tight aureole is lower (0.03 → 0.018), so only the disc reaches the shoulder |
| **The white sun** | Smeared into a grainy diagonal band | The shaft march gathered every over-bright pixel toward the primary, and the companion, a fifth of a screen away, is over-bright | Shaft emitters are confined to 0.13 screen heights round the primary (`SHAFT_EMIT_RADIUS`) |
| **Dust bars** | — | — | Two thin strata of high dust at fixed heights over the suns' bearing, broken into long lengths, wavering. Against the suns' glow they are dark with a burning edge, further out they glow rose-gold, and they veil the ember where they cross it. The sinking ember (the level dusk) passes down behind them |
| **Cirrus** | Long ruled diagonal strokes | Unbent streets streaming toward the suns line up as a comb | A slow warp bends the fibres, a slow mask gathers them into drifts, and a third read breaks the streets into wisps (one more fetch) |
| **Far crest glow** | A chain of beads | Bisected term by term: it is the crest top catching the low sun (direct light), and it showed only on triangles that happened to expose it. Far off, the grid is a strip of 8-pixel-wide slivers under a pixel tall, and a lit crest one row high falls between rows | The normal's turn over the crest is filtered onto the windward side as distance grows (`lean`, up to 0.07 of the phase), and the glow reaches down the windward approach too. Both land on triangles the eye always sees: one continuous line. The crest's footprint is now a smooth estimate (fwidth is constant per triangle), and a shading normal facing away from the eye is bent to grazing |
| **Wind ripples** | Sparse swirly patches, rings near the camera | The phase was `dot(xz, dir(x)) / λ(x)`: direction and wavelength both varied with position, so a hundred units out their derivatives multiplied the whole world coordinate and folded the ripples into loops | Fixed direction and wavelength; the noise offsets alone bend them and make their spacing breathe. The near slopes now carry real wind ripples |
| **Shadowed sand** | A flat mauve field | Sky light depended on N.y only; a ripple's tilt changed nothing | Ripple troughs carry a little occlusion, the sun-side horizon reaches tilted faces (read from the normal's lean), the violet fill is about a fifth stronger, and blowing-sand sheets are dimmer in shadow (they read as a light leak) |
| **Depth** | One even peach band across the mid-erg | — | Banks of suspended dust drifting downwind: a slow noise read 70 % of the way along each view ray scales the height haze between 0.3× and 2.7×, in the shared atmosphere, so sand, rock and every grain of dust sit in the same banks |
| **The worm's maw** | A speaker grille on a closed dome; a plain orange cone when open | **A bug.** The cap's rings run forward from the rim while the body's run back from it, so its triangles wind the other way and its front faces are its inside. The closed dome showed its teeth (a lattice of 300 × 72 dots) to the world, and the open bell showed hide where the eye looks in | The inside test is flipped on the cap. The closed dome is pleated hide; the open bell shows three staggered rows of triangular teeth of uneven size pointing into the throat, and three more rows run down it. Teeth darken toward the gum, the flesh lies in wet folds, and each body plate has its own tone |
| **The Sentinel's strata** | Faint diagonal scratches | The bed period varied across the face, so neighbouring beds converged | Level beds with a gentle undulation |

**Cost.** Static, at High (WGSL bytes / texture reads in the fragment stage, origin/main → this
pass): sky 13.3 → 17.9 KB / 5 → 9 (sky pixels only), dunes 27.1 → 28.6 KB / 7 → 8, rocks 7.0 → 7.7 KB
/ 2 → 3, worm 6.6 → 10.0 KB / 1 → 2, each dust system +1 read (the dust banks). Frame cost was
**not resolvable**: other sessions shared both GPUs. Interleaved playground rounds (render 60 frames
in one task, await the queue, median of 9; arms alternated) gave per-round medians of 1.7–3.5 ms on
the RTX 5080 at 2400×1350 and 63–130 ms on the Radeon 610M at 1600×900 (High) for the SAME build, with
the arms' overall medians within that spread of each other and in no consistent order. Re-measure
with the §8 lane on a quiet machine.

**Verified.** Playground on WebGPU and `forceWebGL=1` at High and Low (rest, deep dusk, the idle
breach from the game lens and a tight one, the maw open and closing, a Quad with the board mock,
three-line clear, lock); the real game (single player, High, six hard drops) on the RTX 5080; no
console, WebGPU validation, WGSL or TSL message in any capture. New gate:
`tests/unit/shifting-sands-shaders.test.js` builds every material and the post output through the
WGSL and GLSL node builders at High and Minimal (size, NaN/Infinity literals, stringified nodes,
equal smoothstep edges, MaterialX noise, unassigned WGSL vars) and pins the pass's three fixes: the
ember's own colour, no fwidth in the crest's turn, the cap's inside chosen from its flag.

## 12. Living pass (2026-11-18)

`feature/shifting-sands-living`. An audit of the whole theme, then a pass on everything the audit
found weak. The composition, the dune field, the drum and the worm director of §3–§5 stand; this
section replaces what §4–§7 say about the sky's one axis, the lathe formations, the worm's body,
the event table and the tiers where they differ.

### What the audit found

- **The worm**, the hero, was a plain dark tube with a flat grille for a mouth.
- **The formations** read as lathe work: a fluted drum with pleats like a curtain.
- **Time** had one axis (golden hour ↔ deep dusk); nothing else changed by itself but the worm.
- **Events** were the same two shapes at different counts: a ring (lock, twist, back-to-back) and a
  dust column (one, two, three lines, a perfect clear). A game over had no answer at all.
- The geysers were soft blobs, the worm's sand was flakes, the crests' spindrift was barely there,
  the near sand's glitter was a field of sparks, and three of the seven piece colours were warm
  golds and corals a few degrees of hue apart.

### What changed

| Part | Now | Where |
|---|---|---|
| **Hours** | The dusk is a walk through four stations, there and back in ten minutes: golden hour; the ember's sunset (it sinks onto the Rampart, only the crests still catch it); the second sunset (the white sun alone on the horizon, gold as it sets in its turn, a crimson afterglow where the ember went, first stars); the night (two moons light the erg in silver from over the Sentinel, with cast shadows of their own). A level is still a step along it. What a sun does to the land (`sunLight*`) and to the air (`glow*`) are told apart, so the afterglow outlasts the sunset | `shifting-sands-hours.js`; a second horizon tangent baked toward the greater moon (`aMoon`) in `shifting-sands-terrain.js` |
| **Night sky** | A star field with its own colours, the star river (a band of unresolved light with bright clouds and a dark rift) standing over the bearing the suns set on, falling stars, moons that brighten | `shifting-sands-sky.js` |
| **Weather** | Six weathers on a wheel of their own (76 s each against the hours' 100 s, so the same hour never comes round under the same sky): clear, cirrus streets, a cloud ceiling open along the horizon and lit from below, hanging dust (the suns as discs the eye can rest on), wind (the crests smoke, gust fronts cross the erg), and a wall of dust that travels the far horizon with lightning in its body | `shifting-sands-weather.js`, spent in `applyAir` / `applyStorm` |
| **Happenings** | By the clock, whatever the hands do: a dust devil walks the far erg every 47 s, a falling star every 13 s once the stars are out, a gust front every 9.5 s when it blows; the idle worm as before | `runHappenings` in `shifting-sands-world.js` |
| **The worm** | Armour plates with lips that overlap like scales (no two alike, every fourth a greater ring), nine keels that boss each plate, a slow swallow down its length and a screw's turn as it drives; a pointed bud of a head whose five petals open into a crown ringed with fangs; a throat that glows hotter the deeper the eye looks. Normals from the surface itself (finite differences in the vertex stage), a smooth one for the silhouette's rim | `createWorm`, `WORM_TIERS` in `shifting-sands-worm.js` |
| **Formations** | Sculpted by script in Blender: the Sentinel (a jointed butte on a talus apron strewn with fallen blocks, a finger of rock off one end), a totem spire, a mitten, a natural arch, hoodoo knobs, a hogback fin, a tilted slab; baked occlusion and exposure per vertex; two levels of the same solids; shadow cylinders measured from the meshes | `scripts/blender/shifting_sands_rocks.py` → `shifting-sands-rock-models.js` (generated, 1.8 MB), stood by `shifting-sands-rocks.js` |
| **Sand in the air** | Geysers are a fed jet of bright grains in a mushroom of dust; the worm's sand is fine streaks; every billow has a lit side (`puffShade`); the spindrift is nearly twice as many veils and pours when it blows; the near glitter is a few slow glints | `shifting-sands-fx.js`, `shifting-sands-terrain.js` |
| **Pieces** | Seven colours that stand apart: the white sun's gold, the ember's coral and the afterglow's rose are now far apart in hue and lightness | `shifting-sands-tetrominos.js` |

### Events: an effect of its own for each

| Event | Answer |
|---|---|
| Piece lock | The drum's ring (as before; louder on a hard drop and along a chain) |
| One line | **A gust front**: a line of driven sand crosses the erg downwind, from behind the eye to the far dunes |
| Two, three lines | **Geysers** of sand, one a line, in the side zones (three also burst the suns) |
| Quad | **The worm** is summoned (as before, in its new body) |
| Twist | **A dust devil** rises beside the board and walks off over the dunes (a smaller one for a twist that cleared nothing) |
| Back-to-back | **Crest fire**: on every ridge a cold spark runs outward along the brink, the crest glowing gold behind it; the drum answers twice |
| Combo, cascade | The gold glows and the wind rises (as before) |
| Perfect clear | **The chorus**: three giants rise one after another out by the horizon, each in its own stretch of it, sand thrown where each breaks the surface and where it strikes; the drum's greatest ring, crest fire, the suns' lingering flare |
| Level up | **The front passes**: the wall of dust runs the whole horizon in seven seconds, taller than it ever stands, lightning in its body, and the hour has moved on behind it |
| Fever | The sandstorm, and the worm comes for the drummer (as before) |
| Game over | **The hush**: the wind dies, the gold dust hangs, one last slow ring rolls out, and the evening moves on (the ember sinks, the stars come nearer). A new run brings the day back with a front of sand |

Everything is still a uniform write into a pooled slot (unit-tested: the scene graph is the same
before and after a burst of every event), and nothing moves in a jump when events overlap (a
60 Hz walk through a perfect clear, a twist and a level at once).

### Playground

`playground.html?effect=shifting-sands` gained: `dusk=0|0.3334|0.6667|1` (the four stations),
`weather=clear|streets|deck|haze|wind|front` (or a phase), `wallAz=<deg>`, and
`event=hard|single|double|triple|twist|spin|b2b|perfect|over` beside the old ones.

### Tiers and cost

| | Minimal | Low | Medium | High | Ultra | Extreme |
|---|---|---|---|---|---|---|
| Worm tube (rings × segments) | 128×30 | 192×40 | 256×50 | 384×60 | 448×70 | 512×80 |
| Formations | light level | light level | light level | full | full | full |
| Night's own sky (faint stars, star river, falling stars) | – | – | ✓ | ✓ | ✓ | ✓ |
| Cloud deck's fine tatters | – | – | – | ✓ | ✓ | ✓ |
| Worm sand / spindrift / geyser per slot | 0 / 0 / 60 | 600 / 36 / 110 | 1100 / 80 / 170 | 1800 / 130 / 240 | 2400 / 170 / 300 | 3000 / 210 / 360 |

GPU time a frame, playground live at 30 fps with timestamps, this machine's RTX, 1920×1080, ten seconds a
case, main and branch interleaved (`profile=1&trackTimestamp=1&maxFps=30`): High at rest
0.46 → 0.55 ms (two rounds: 0.466 / 0.462 against 0.550 / 0.563); with the cloud deck 0.60, at
night 0.49, with the front standing 0.62. Low 0.30 → 0.43 ms with the deck up (measured before the
deck's fine read was dropped on the lighter tiers; not re-measured). **Not measured:** an uncapped
frame rate, the integrated GPU, a phone.

### Verified

- Playground on WebGPU and `forceWebGL=1`: every hour, every weather, every event, the worm from
  the game lens and a tight one, Low and Minimal, a 390×844 portrait frame; no console, WebGPU
  validation, WGSL or TSL message in any capture.
- The real game (single player, High, WebGPU, headless Chrome): real hard drops, then every event
  through the game's own bus and a game over; the world's readings confirmed each reached it; the
  only console lines were the browser's autoplay notices.
- Unit tests: `tests/unit/shifting-sands-living.test.js` (25) beside the theme's other five files
  (100 in all), the shader gate building every material (the dust devils included) to WGSL and
  GLSL at High and Minimal. Typecheck, the lint and TypeScript ratchets, architecture fitness,
  dependency boundaries, the theme lifecycle audit, the palette gate and the IP-string gate pass.
- Gotchas #1518 (a cloud deck in rows is a sunburst), #1608 (a moonlit desert as a snowfield),
  #1743 (crest fire as a band) and #1744 (a dust devil as a glass ribbon).

### Open

- The theme icon and `docs/theme-screenshots/shifting-sands.png` still show the old worm and rocks.
- The Sentinel's cliff still has a few large square slabs that read a little built; its talus is plain.
- A level's front crosses behind the board: in a solo layout the side zones see it enter and leave.
- The far worms of a chorus may cross one another, and one may pass behind the Sentinel.
- Local multiplayer and Infinity layouts were not captured; the devils and worms take the open
  stretches from the same layout rects, which the unit tests cover for the solo layout only.
- §8's frame-cost lane has not been re-run for this pass.

## 13. Shifting Sands visual audit and refresh, 2026-12-12

![The worm rises between the arch and the Sentinel](shifting-sands-overhaul/dec-breach.jpg)

The two sunsets, the long slope in front of the camera and the dark silhouettes at the horizon
carry this composition. Keep the centre quiet. Spend the brightest light on the sand moving at
the edges, the worm's opening jaws and the infrequent events that change the whole sky.

| Opening view before | Opening view after |
| --- | --- |
| ![Original opening](shifting-sands-overhaul/dec-before.jpg) | ![Updated opening](shifting-sands-overhaul/dec-after.jpg) |

### What the audit found and what changed

| Surface | Weak point in play | Change |
| --- | --- | --- |
| Worm | Repeating rings and a short glimpse of the teeth made the head hard to follow against the sky. | Keels break the outlines of the plates. A travelling contraction glows through the collar. The jaws open towards the viewer and stay open through more of the ascent. The lip meets the body along a common radius. |
| Breach | Large flakes obscured the silhouette. The smallest tier lost most of the impact. | Separate the ballistic fingers of the spray from the fines, keep the curtain shedding along the back, and give the rolling dust a shaded interior. Entry and exit still sample the actual surface. Minimal now has 350 instances per near worm and High has 2,150. |
| Sand | The long shaded face looked smooth. Wind off the crest was hard to see, then clumped when brightened. | Larger scallops under variable ripples, fine grain in the shade, moving pools of shade, a thin scouring layer along the crest and spaced veils that lift and fall. Glints vary in size, direction and colour. |
| Rock | The main butte had broad, regular walls. The arch and spires merged with the distant ridge. | Reworked the buttresses, cut channels through the beds, tapered the crown and scattered more talus in Blender. Rebuilt both mesh levels and adjusted the framing and light on the formations. The arch now has more open sky through it. |
| Sky | The brightest sky flattened the cloud edges. Both pairs of discs could leave a tall frame. | A deeper violet upper sky, rose-lit cloud fibres and a broken lower deck frame the two warm discs. Surface detail on the crescents and a quieter star field carry the cool half of the sky. The apparent bearings fit the lens while the ground keeps its baked light directions. |
| Wind and weather | Dust devils blended into the butte. Scaling absolute time during a level change could replay lightning rapidly late in a run. | Move the funnels into open sky, break up their edges, and light the rotating wall. The storm follows a continuous clock and crossfades to a slow, forked glow at the advancing edge. |
| Well and queue | A high score panel covered the right-hand skyline. On a phone, the worm could disappear behind the well. | Plum backing and amber trim, a low landscape ledger and a compact portrait queue. Short lanes allow foreshortened breaches. Keep the existing piece colours, danger treatment, collision rules and timing. |
| Infinity and local play | The Infinity score panel hid the head. Four player cards could hide both suns, and a slow setup sometimes left the scene unaware of all four boards. | Reserve the space between the Infinity score and tower. Lift the discs above crowded nameplates and let the worm turn towards the camera in the gaps. A single check on the first lock catches a late board reveal. |
| Picker | The picture still showed the earlier animal and terrain. | Rendered the new silhouette framing the sun, then baked its transparent disc, AVIF and passage colours. |

The four light settings still move from gold through the two sunsets to night and back over ten
minutes. Weather changes on a separate 76-second cadence. Within a hold, clouds, cast shade,
wind and drifting sand move at different rates. Level and chain progress, ambient vortices,
meteors and the seeded breach paths add variation at shorter intervals.

| Second sunset | Night |
| --- | --- |
| ![Low sun behind the arch](shifting-sands-overhaul/dec-sunset.jpg) | ![Three distant breaches under the moons](shifting-sands-overhaul/dec-moonrise.jpg) |

### Event effects

The audit compared all thirteen event previews. The two locks shared one ring, combos mostly
raised brightness, double and triple clears differed mainly by count, and some geysers fell
outside the lens. Clearing the entire well needed a stronger finish. The effects now build in
scale from the foot of the board to the sky.

| Event | Visual cue |
| --- | --- |
| Lock | A narrow pulse in the ground that breaks up over the slopes. |
| Hard drop | A short outward kick of grains at the foot of the well with the heavier pulse. |
| Combo | Twin curls rise and cool towards blue with cascade depth. |
| Single | A low, slanting gust sweeps grains across the slip faces. |
| Double | Two broad, staggered plumes on opposite sides where the layout allows. |
| Triple | Three flights split into fans above the plumes. |
| Quad | A low herald followed by the close breach, falling curtain, impact and settling hole. Further quads during the leap call staggered jets. |
| Spin without a clear | A short dusty funnel catching scattered sparks. |
| Clearing twist | A tall, counter-rotating spiral wound with a bright thread. |
| Back-to-back | Two opposite-coloured sweeps, a delayed second beat and blue fire along the crests. |
| Clean canvas | Distant breaches in sequence, expanding sun and moon halos and a sustained shower at the sides. |
| Level | The storm front rolls across the skyline with branching light inside it. |
| Game over | A last ground pulse, light sinking towards night and the airborne sand slowing almost to a stop. A fresh run brings the wind back. |

| Triple | Back-to-back |
| --- | --- |
| ![Triple](shifting-sands-overhaul/dec-triple.jpg) | ![Echo](shifting-sands-overhaul/dec-echo.jpg) |
| **Level change** | **Solo game with overlapping events** |
| ![Storm](shifting-sands-overhaul/dec-storm.jpg) | ![Live game](shifting-sands-overhaul/dec-game.jpg) |

### Verification and reproduction

Open the [playground](http://localhost:5173/playground.html?effect=shifting-sands&maxFps=30&hud=0)
after running `npm run dev:playground`. Append the query for a repeatable frame. The well
preview uses the shared solo layout and its stylesheet. The solo captures used keyboard drops.
The local games used bots. Rare events were triggered through the game's event bus.

| View | Extra query or capture |
| --- | --- |
| Opening | `&t=0` |
| Breach at 1600 × 900 | `&breach=1&t=3.12&wormAz=-11&wormDist=970&wormHeading=-146&wormR=34&dusk=.16` |
| Long shadows | `&t=55&dusk=.52&weather=streets` |
| Night | `&t=12&dusk=1&event=perfect&eventAge=5.7&forceWebGL=1` |
| [Portrait at 390 × 844](shifting-sands-overhaul/dec-portrait.jpg) | `&t=12&board=1&event=quad&eventAge=3.65` |
| Lower motion | `&t=12&board=1&quality=Minimal&reduced=1&event=perfect&eventAge=2.3` |
| Late storm | `&t=2803&event=levelUp&eventAge=3&weather=clear&dusk=.52` |
| Picker at 1024 × 1024 | `&icon=1&breach=1&t=5.75&iconPitch=2.7&iconYaw=30&iconFov=23&wormAz=-30.25&wormDist=1190&wormR=32&dusk=.185` |
| Solo at 1440 × 900 | [Quad](theme-screenshots/shifting-sands.png) · [Clean canvas during the dive](shifting-sands-overhaul/dec-game.jpg) |
| Other modes at 1440 × 900 | [Infinity](shifting-sands-overhaul/dec-infinity.jpg) · [Two players](shifting-sands-overhaul/dec-duo.jpg) · [Four players](shifting-sands-overhaul/dec-versus.jpg) |

Chrome DevTools captures covered all thirteen events on WebGPU High and WebGL2 Minimal,
portrait, tablet, the hour and weather changes and reduced motion. The renderer reported no
shader or validation errors. The solo, Infinity and local games ran on WebGPU High. The
four-player capture held the theme clock at the turn of the breach. A delayed match setup
also verified that the first lock recovered all four board positions. Chrome warned that
Windows ignores the adapter power preference.

The 108 theme tests and 375 related checks passed. The new tests cover tall framing, side
lanes, Infinity and late layouts, event suppression, pool reuse, a late level transition
and shader compilation.

The new grain trails share one instanced draw with five reusable strips. Only the affected
strip changes on a hit. Idle periods collapse the draw to one degenerate instance. Reduced
motion shortens the travel, lowers the count, slows the sand and holds the camera steady.
The flash setting attenuates the flare, sky rings, lightning and post flash.

Two 6.5-second samples of a moving breach in the WebGPU playground on this machine's NVIDIA
Blackwell adapter used a 1280 × 720 drawing buffer, DPR 1 and a 30 fps cap. Each yielded
195 CPU samples and 194 frame intervals.

| Tier | Median interval | 95th percentile interval | 95th percentile CPU | Renderer memory estimate |
| --- | ---: | ---: | ---: | ---: |
| High | 33.3 ms | 34.2 ms | 1.5 ms | 33.0 MB |
| Minimal | 33.3 ms | 33.6 ms | 1.2 ms | 24.1 MB |

Only six GPU timestamps came back per tier. These short runs check pacing at the cap.
They do not measure uncapped throughput, integrated graphics or whole-game frame cost.
When lanes are crowded, distant worms can still pass behind rock or one another. In
four-player mode the boards can cover part of the body and spray during a close pass.
