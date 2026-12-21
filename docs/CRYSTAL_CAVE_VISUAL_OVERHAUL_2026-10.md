# Crystal Cave — the resonant hall (visual overhaul, 2026-10-05)

**Status: implemented (branch `feature/crystal-cave-masterpiece`; second pass on `feature/crystal-cave-overhaul`, below). A record of what was built
and how it was checked — not a backlog.** Supersedes the "jeweled cathedral" overhaul of the
same week (commits `ee1f1c7a`, `f353a924`), whose flat-shaded procedural cave this replaces
and whose record is in this file's history.

| Before | After (High, native WebGPU) |
| --- | --- |
| ![before](crystal-cave-overhaul/before.webp) | ![after](crystal-cave-overhaul/idle.webp) |

## Moving light and crystal rosettes · 21 December 2026

| November build at 12 seconds | December build at 12 seconds |
| --- | --- |
| ![Original reflections](crystal-cave-overhaul/december-before.webp) | ![Moving light on the banks and water](crystal-cave-overhaul/december-after.webp) |

The November cave already had a strong silhouette, a real mirror on the higher tiers and a
Blender bake with separate light channels. Those stay. Screenshots at playing size exposed
four problems.

| What the player saw | Revision |
| --- | --- |
| Two broad, almost flat turquoise faces and repeated splinters | The far cut now casts a slanted band through the first refracted ray, including on Minimal. Directional colour, bright roots, clear tips and fine needles on the higher tiers give the glass depth. A second Blender cut, a broken plate, shares the original splinter draw and fourteen-plane budget. |
| A row of white bars under the chimney and little change between levels | Uneven apertures spread out towards the pool. A moving plane picks out inclusions, seams in the rock, dust and the surface of the water together. Large tips cast light along their axes, downward from the vault and outward from the banks. The light changes mineral every 17 seconds. Five hours at 90 seconds and six palettes at 107 seconds drift independently. Watermelon tourmaline brings rose and mint into the rotation. |
| Reflections stretched across overlapping rings and the foreground net competing with the island | Slick and ruffled patches alternate, a second crest trails the first, the combined slope is bounded and light glitters on the moving crests. The existing baked fallback stays on Low and Minimal. |
| Clears differed mainly in line count, with some accents hidden by the well and score | A dark well and faceted queue and score keep the board legible. The right rosette measures the live score panel, which includes more rows than the preview. Narrow screens fit both figures in the side strips. |

### Event cues

| Event | Motion |
| --- | --- |
| Lock and hard drop | Light of the piece's colour travels to its mineral. A hard drop also drives a point down beside the stack and splits it on impact. |
| Single, double, triple and four lines | A flying spear, crossing pair, rising trident and four-feather wing with a delayed echo. Each grows the shore and sends a wave through the cave. |
| Cascade and sustained chain | The colour advances and a braided lattice connects the large tips. When the chain ends, the links fall into the pool as sparks. |
| Twist | Three short blades turn for a zero-line twist. Five longer blades and a spiral mark a clearing twist. |
| Back-to-back | Two spears descend in sequence on each bank and the skylight opens. |
| Level up | Five rising pendants follow the five staggered mineral chimes. |
| Perfect clear | Two twelve-point rosettes unfold, turn in opposite directions and release golden spirals. A return wave travels from the island. |
| Game over | The figures dissolve, fragments sink, the shore withdraws and pending celebrations stop. |

| Solo play | Perfect clear triggered on the same layout |
| --- | --- |
| ![Amethyst frame and queue](crystal-cave-overhaul/december-solo.webp) | ![Rosettes outside the board and score](crystal-cave-overhaul/december-clear.webp) |

All figures reuse the existing fixed pool of instanced strips. The tip fans add one instanced
mesh. The scene keeps its existing pass count. Reduced motion holds the moving plane and
the rotation of the figures. Reduce flashing attenuates tip glints, sparks and event light.

For comparison, use `playground.html?effect=crystal-cave&hud=0&maxFps=30&t=12` and add
`&board=1&event=perfect&eventAge=0.81`, `&level=6` or `&quality=Minimal&forceWebGL=1`.
Checked the individual event previews, WebGPU and WebGL2, portrait at 390 × 844 and the
live solo board. The 1280 × 720 capped preview showed similar median frame intervals
before and after (34.6 and 34.4 ms). This is a pacing check at a 30 fps cap.

An uncapped High preview with the board visible ran for 20 seconds at rest, then 20 seconds
with a drop and clear every 650 ms, a back-to-back every third drop and a perfect clear every
fifth. In headless Chrome on NVIDIA Blackwell with WebGPU at 1280 × 720, the last 1,200
frame intervals in each run had a median of 5.6 ms. The 95th percentiles were 6.3 and
6.4 ms respectively. Over the full intervals, 2 of 3,522 and 6 of 3,507 frames took longer
than 16.67 ms. These timings describe one desktop preview. Physical phone performance
is unmeasured.

## Crystal habits and light on water · 26 November 2026

The cyan bank on the left, the amethyst bank on the right and the amber island at the far end
already gave the hall scale. The revision keeps those landmarks and the Blender lighting bake.
Geode inspired two choices here: let the mineral determine the shape of a specimen, and let a
gameplay event travel through the surrounding rock and water.

| Surface | What the audit found | What changed |
| --- | --- | --- |
| Floor clusters and chandeliers | The five minerals shared nearly the same long shaft and point. Some axial glows read as straight tubes. | Aqua grows in broad blades, rose in plates, sapphire in slim spars, amber in lances and amethyst in deep crowns. Hanging specimens have longer points. The traced glass carries growth zoning, fine fluid inclusions and healed fractures. Every root and tip keeps its authored position. |
| Suspended shards and sparkles | The scene had billboards for dust and glitter. The open air between the banks had little solid geometry to catch the skylight. | A double-ended, diagonally cleaved quartz model made in Blender turns in pockets of air. Light refracts through its fourteen facets. Motes drift in eddies and fade as they complete a rise. |
| Rock and skylight | The stone's fine noise was clearer up close than at play distance. The beam's old angular lookup illuminated each side almost evenly. | Pale calcite beds and iron-stained contacts follow the folds of the rock. Unequal slits in the chimney cast fingers of light with shadow between them. The vault, suspended shards and reflective water share the direction of the light. |
| Pool | The full mirror carried the island beautifully. Minimal water behind the near banks looked flat. Strong event rings could look stamped onto the surface. | Cross-ripples break the reflection. A tile baked by refracting 2.36 million rays through a periodic water surface casts moving folds of light on the bed and wet stone. Low and Minimal recolour a baked image of the actual crystals and banks with the live palette, using two texture reads in the water material. |
| Time, colour and glow | The existing daylight and mineral clocks gave longer sessions distinct palettes. The opening still held much the same pattern of light during the first few placements. | Refracted mineral light now sweeps one patch of the pool over 23 seconds, visiting five banks in turn. It takes its colour from the current vein and its strength from the hour. Shard rotation and the changing openings in the light run independently. |
| Board and events | Several clear counts drew the same fan. The distant heart hid behind the well on large hits. A twist payload could omit the locked piece's location. Some piece styling applied only to the small previews. | Locks send light to nearby specimens. A hard drop cuts down the bank. Singles, doubles and triples split into distinct patterns, four-line clears open faceted fans, and a perfect clear raises two translucent crowns. Twists curl around the last lock, cascades link crystals and back-to-backs open the skylight. Five minerals light in succession on level-up. Game over withdraws the growth. The seven mineral piece colours remain distinct in the queue and on the board. |

[Full-size cave](crystal-cave-overhaul/mineral-hall.jpg) ·
[Before and after at High and Minimal](crystal-cave-overhaul/mineral-comparison.jpg) ·
[Daylight and mineral changes](crystal-cave-overhaul/mineral-hours.jpg) ·
[Gameplay event gallery](crystal-cave-overhaul/mineral-events.jpg) ·
[Live solo board](crystal-cave-overhaul/mineral-solo.jpg) ·
[390 × 844 portrait board](crystal-cave-overhaul/mineral-portrait.jpg)

The floating solids share one instanced draw per scene pass. Event light uses fixed pools and
the pool shader skips inactive rings. The High tier keeps its planar mirror. Low and Minimal
use the baked reflection without rendering the scene a second time. The asset gate reconstructs
both water textures and compares their decoded pixels with the shipped files.

Visual checks covered the individual events, the moving camera, High on native WebGPU and
WebGL2, Minimal on WebGL2, and a populated solo game on both backends. The final playground
captures showed no shader warnings or validation errors.

At 1280 × 720 on the NVIDIA Blackwell adapter, the production-compiled High scene drew
38 calls both at rest and at a six-lock combo with 294 active sparks. With the playground
capped at 30 fps, two 7.4-second samples of each pinned frame had median frame intervals
of 33.3–33.4 ms. The combo's 95th-percentile intervals were 34.1 and 33.8 ms. These figures
cover the scene renderer at that resolution and cap.

## Second pass (2026-10-20): the light in the air, and glass

Branch `feature/crystal-cave-overhaul`. The first pass left the air empty and the crystals
reading as tinted candy: every stone glowed evenly from inside, saw only a dark, featureless far
field through itself, and the carpet of small points glowed as brightly as the heroes, so it
read as confetti floating in the dark. The skylight's beam was a faint grey smear.

| Before | After (High, native WebGPU) |
| --- | --- |
| ![before](crystal-cave-overhaul/air-before.jpg) | ![after](crystal-cave-overhaul/air-idle.jpg) |

- **The light in the air** (`crystal-cave-atmosphere.js`, in the post before bloom). Every
  cluster of big crystals is a lamp in the cave's damp air (`planAtmosphereLamps`: the big
  stones grouped by family into up to sixteen weighted centres). A lamp is a soft point light,
  and the light a straight view ray gathers from it has a closed form, an `atan` pair over the
  ray's closest approach, so every lamp is integrated exactly along every pixel's ray up to the
  scene depth: a stone in front of a lamp cuts its halo. Rays that pass far to a lamp's side
  gather little of it (a halo, not a veil). A mist hangs over the pool, denser at the water and
  lying in drifting banks (one noise read per pixel, where the ray crosses the mist's middle).
  The lamps take the families' live levels, so a lock that flares a family flares the air
  round its crystals, and each lamp breathes slowly out of step with the others.
- **The skylight's shaft** is integrated in the same pass: the air round the chimney's axis lit
  with a Gaussian profile that widens down its cone, `√(2π)·σ / sin θ` at the ray's closest
  approach to the axis, only in front of what the ray hits (the rock pillar cuts it), streaked
  by angle round the axis and brightest at the chimney's mouth. When the post draws it the
  air's mesh beam is hidden (Low and Minimal, without post, keep the mesh).
- **Glass.** The first exit of each traced ray now looks at the cave behind the stone: a copy of
  the frame drawn so far (rock, pool), at the point a metre or two along the refracted ray, one
  read per wavelength where the tier disperses, so the rock behind a crystal is seen warped and
  fringed through it. The far facets' edges show through the clear body as fine lines of caught
  light (`gemExitEdgeGap`: how far past the exit the ray would have met the next face). A facet
  that mirrors the skylight or the far heart flashes whole, so facets flicker as the view
  drifts. The even inner glow is lower, the far field's lights brighter, so facets differ.
- **The small points** glow a third as much as the stones of size and their bodies are darker:
  in the rock they read as glinting mineral, not as lamps.
- **The pool mirrors the light in the air.** The air's light is one function of a ray
  (`createCaveAirLight().gather`), shared by the post (along each pixel's view ray, up to the
  scene depth) and the pool, which gathers it along its mirrored ray: the crystals' halos and
  the skylight's shaft lie in the water under them, as the mirror pass alone cannot show (the
  air is drawn after the scene). Two trains of fine ripples cross the swell and break the
  reflection into a slow shimmer, and where they tilt toward it the shaft's reflection breaks
  into glints. The bed under clear water is dark with a contrasty caustic net (it had an even
  teal glow that read as murk), and the haze no longer lays a brighter teal band over the
  water. Without a mirror (Low, Minimal) the water is more opaque and its sheen dimmer, so the
  far pool stays water rather than a pale sheet.
- **The rock** carries what a wet limestone cave has: flowstone flutes run down every steep
  face (walls, stalactites), varied by a broad field so they never read as bark; thin calcite
  veins catch the crystals' light in places; the baked occlusion now shades every light, so
  crevices hold their dark; and the stone is wetter, its sheen stronger.

| Inside the stones | The hall | Combo ×7 |
| --- | --- | --- |
| ![close-up](crystal-cave-overhaul/air-closeup.jpg) | ![hall](crystal-cave-overhaul/air-hall.jpg) | ![combo](crystal-cave-overhaul/air-combo.jpg) |

| The pool | The vault | A wall |
| --- | --- | --- |
| ![pool](crystal-cave-overhaul/air-pool.jpg) | ![vault](crystal-cave-overhaul/air-vault.jpg) | ![wall](crystal-cave-overhaul/air-wall.jpg) |

Verified in the playground on native WebGPU (RTX 5080 Laptop) and with `forceWebGL=1`, at
Extreme, High, Medium, Low and Minimal, in portrait with the card, and with lock, hard drop,
four-line and combo events: clean consoles throughout. `tests/unit/crystal-cave-shaders.test.js`
(new) builds every material in the cave and the post's lit composite and output through the
WGSL and GLSL node builders at High and Minimal. Two traps are in the TSL skill's gotcha table:
the shared viewport copy read in both the main pass and the pool's mirror (destroyed texture
every frame), and a capture taken before the High pipelines are created (a black frame that
looks like a NaN).

The first pass's record follows.

## What the player sees

A hall of rock under a hanging vault, a still pool running its length. Turquoise crystals
fan out of the left bank and an amethyst geode out of the right; spars of amber and rose
grow from the walls above them, chandeliers of crystal hang between the stalactites, and at
the far end of the hall a warm amber heart stands on an island and lays its reflection
down the water. A shaft of pale light falls through a chimney in the vault, glow-worms
pick out the ceiling, and every stone carries a slow light of its own that climbs it out of
step with its neighbours.

The crystals are not painted: each one is traced. You look into them, see the far faces
through the near ones, a filament of fire on the axis, the veils of earlier growth, and now
and then the rainbow of a healed fracture; as the view drifts, facets flash.

The board card hides the middle of a landscape screen, so the picture is composed for the
two side thirds and the strips above and below the card. Portrait keeps the same cave with
a wider lens; there the card covers most of the screen and the cave is a margin.

| Inside the stones | In the game |
| --- | --- |
| ![close-up](crystal-cave-overhaul/closeup.webp) | ![in game](crystal-cave-overhaul/in-game.webp) |

## How the cave answers the game

`CrystalCaveReactions` is a pure director. It keeps a brightness per mineral family, the
cave's excitement and its hum, and hands the world a short list of cues described on the
board (which side, how high, how strong). The world turns cues into light at the card's
edge beside the action.

Every tetromino belongs to a mineral family through its colour — T and L aqua, O amethyst,
Z sapphire, S rose, I and J amber — and that family's crystals answer it.

| Event | Response |
| --- | --- |
| Piece lock | A glint where the piece landed; motes of its colour leave the card's edge beside it, shedding glitter, and cross to crystals of its mineral on that side. Each stone they reach rings — a pulse of light runs from its root to its tip, which flashes — and that family glows brighter through the whole cave, on the rock around it too. A ring spreads on the water under the piece. A long hard drop (`HARD_DROP` distance) sends more and shakes glitter out of the vault. |
| Line clear (1–3) | A prismatic fan bursts from both sides of the card at the cleared rows; a wave of light leaves the board and every crystal in the hall rings as it passes, the rock with them; rings cross the pool; and new crystals grow at the water's edge, one cluster per line. They stay for the rest of the game. |
| Four lines | All of that, a second fan and a second wave, the skylight flares and the vault rains light. |
| Combo / streak | Crystal tips link into a lattice of beams. Cascade depth (`COMBO`) or consecutive clearing locks add links, reaching deeper into the hall, while the stones hum with standing bands of light. A lock that clears nothing breaks the chain and the lattice falls as sparks. |
| T-spin | A pinwheel of sparks and a star beside the board. |
| Back-to-back | Holds the hum and the lattice. |
| Perfect clear / level up | The heart of the cave answers: it flares, and the wave runs from the far end of the hall toward the player. |
| Game over | The cave dims, what grew during play withdraws, and the light slowly returns. |

Everything honours `backgroundComboEffects` and `pieceLockRipple`, pauses with the theme
and is driven by simulation seconds. No event allocates: sparks, fans, beams, rings and
scheduled follow-ups all come from fixed pools, and the sprouting crystals are part of the
crystal field from the start, scaled to nothing until play grows them.

| Hard drop | Three lines | Four lines |
| --- | --- | --- |
| ![hard drop](crystal-cave-overhaul/lock.webp) | ![triple](crystal-cave-overhaul/clear.webp) | ![four lines](crystal-cave-overhaul/four-lines.webp) |

| Combo ×7 | Perfect clear |
| --- | --- |
| ![combo](crystal-cave-overhaul/combo.webp) | ![perfect clear](crystal-cave-overhaul/perfect-clear.webp) |

## How it is built

### The cavern is authored in Blender

`scripts/blender/crystal_cave_assets.py` sculpts the hall from two height fields (floor and
vault; where they meet there is rock, so walls, columns and the ends of the hall all fall
out of the same data), voxel-remeshes it, gives it lumps, ridges and bedding ledges, and
decimates it to about 146,000 triangles. It then roots every authored cluster on that rock
by ray cast and grows it as a burst, adds a carpet of small points around each root and
veins of them along the walls — about 2,100 crystals — and finds the glow-worm colonies and
the stalactites that drip.

Then it bakes light. The crystals of one mineral family become the only lamps in the scene
and Cycles records the light, direct and bounced, that reaches every vertex of the rock;
that is repeated for each of the five families, for the pool, for a lamp shining down the
skylight's chimney, and for ambient occlusion. The result is eight numbers per vertex, plus
the direction most of the light arrives from.

The generator runs **headless** (`blender --background --factory-startup`). The Blender
session on this machine was holding another project's unsaved scene, so it was not
touched; the script works in its own scene and removes it, and is equally runnable inside a
session. One file comes out, `cavern.glb` (3.6 MB, no textures, no third-party source).
Formats, the regeneration command and the bake are described in
[`src/themes/crystal-cave/assets/ATTRIBUTION.md`](../src/themes/crystal-cave/assets/ATTRIBUTION.md).

### Runtime modules (`src/themes/crystal-cave/`)

| Module | Owns |
| --- | --- |
| `crystal-cave-theme.js` | Lifecycle, renderer, the asset load, gameplay subscriptions, board tracking. |
| `crystal-cave-assets.js` | Loading and decoding the GLB. |
| `crystal-cave-world.js` | Composition root: builds everything below, frames the camera, turns cues into light. |
| `crystal-cave-light.js` | The five families, the environment the crystals reflect and refract, the haze, a shared noise. |
| `crystal-cave-gems.js` | The crystals: one instanced draw, traced in the fragment shader. |
| `crystal-cave-rock.js` | The cavern, lit from its baked channels. |
| `crystal-cave-water.js` | The pool: mirror, see-through bed, rings. |
| `crystal-cave-air.js` | Glow-worms, the skylight's beam, dust, glints on crystal tips. |
| `crystal-cave-effects.js` | The three event pools: sparks, prismatic fans, lattice beams. |
| `crystal-cave-reactions.js` | The event director (pure). |
| `crystal-cave-stage.js` | Board card → world. |
| `crystal-cave-atmosphere.js` | The light in the air (lamps, pool mist, the skylight's shaft) as a function of a ray, gathered by the post and by the pool's mirror. |
| `crystal-cave-post.js` | The light in the air, bloom, tone curve, grade, FXAA. |
| `crystal-cave-quality.js` | One table for everything a tier scales. |

### Techniques (three 0.186.1)

- **Analytic gem tracing.** Every crystal is the same convex solid — a hexagonal prism
  closed by a six-faced termination, thirteen planes — so the fragment shader intersects
  rays with it exactly. It refracts the view ray at the facet, follows it from face to
  face with Fresnel and total internal reflection, absorbs by path length, and splits the
  first exit into three wavelengths. The fire on the axis is a Gaussian filament whose
  integral along a straight ray has a closed form, so its parallax is exact with no
  marching. Growth phantoms are level sets of the termination planes; a fracture is one
  more plane crossing. No backdrop pass and no transparency sorting: the crystals are
  opaque geometry in one instanced draw, sorted nearest first so the depth test spares the
  shader the stones behind.
- **Baked light that still moves.** The rock is unlit geometry carrying eight baked
  scalars. The shader multiplies each by its source's current colour and level, so a
  family that flares in play flares on the stone around it with the bake's soft shadows
  and bounce, at no lighting cost. Fine relief is lit from the baked dominant direction;
  the pool's channel carries an animated caustic net up the walls.
- **One pool, two regimes.** Near the player the surface refracts the lit bed through the
  backdrop (`viewportSharedTexture`, thickness from `viewportLinearDepth`); toward the
  distance Fresnel hands over to a planar mirror (`reflector()`). Rings are real slopes:
  they bend the mirror and the bed and leave a luminous crest.
- **A fixed far field.** Reflection and refraction read one small environment function
  (pool-lit floor, dark vault with hashed glow-worms, four lobes, the board's flash), a
  real WGSL function called many times per fragment.
- **CPU-simulated sparks.** A few hundred points in a fixed pool: the same code on both
  backends, in the playground's deterministic `seek`, and in the unit tests.

Two r186 behaviours cost time and are now in the TSL skill's gotcha table: a helper given
`setLayout` must not sample a texture captured from outside it, and one NaN fragment
(Schlick's `pow` on a cosine a hair above one) blacks out the whole frame through bloom.

### Quality tiers

| Tier | Ray segments | Dispersion / inclusions | Pool | Small crystals | Sparks / fans / beams / rings | Post | DPR cap |
| --- | ---: | --- | --- | ---: | --- | --- | ---: |
| Extreme | 4 | yes / yes | mirror 0.50, refracting | 100 % | 640 / 8 / 14 / 12 | on | 1.50 |
| Ultra | 3 | yes / yes | mirror 0.45, refracting | 100 % | 520 / 6 / 12 / 10 | on | 1.35 |
| High | 3 | yes / yes | mirror 0.38, refracting | 100 % | 400 / 6 / 10 / 8 | on | 1.25 |
| Medium | 2 | no / yes | mirror 0.28, refracting | 70 % | 260 / 4 / 8 / 6 | on | 1.00 |
| Low | 1 | no / no | no mirror, alpha | 40 % | 140 / 3 / 5 / 4 | off | 0.90 |
| Minimal | 1 | no / no | no mirror, alpha | 25 % | 80 / 2 / 3 / 3 | off | 0.75 |

Every tier draws the same cavern, every crystal of any size, and the whole event
language. Low and Minimal draw the scene directly with the same tone curve and no bloom.
The application's render scale also applies to the DPR cap.

| WebGL2 backend, High | Low (no post, no mirror) | Portrait, Low, WebGL2 |
| --- | --- | --- |
| ![webgl2](crystal-cave-overhaul/webgl2-high.webp) | ![low](crystal-cave-overhaul/low.webp) | ![portrait](crystal-cave-overhaul/portrait-low-webgl2.webp) |

## Verification

- **Playground** (`npm run dev:playground`, `?effect=crystal-cave&orbit=0&hud=0`): the
  captures above, each with a clean console (no WebGPU validation errors, no TSL
  warnings), on native WebGPU (RTX 3070 Laptop GPU) and with `forceWebGL=1`. Events are
  reproducible with `&t=14&event=lock|drop|clear|double|triple|quad|combo|spin|perfect|level|over`,
  `&eventAge=<s>`, `&col=0..9&row=0..19`, `&piece=T`, `&combo=<n>`, `&grown=<n>` and
  `&board=1` for a stand-in card; `&view=left|right|hall|deep|icon` or
  `&eye=x,y,z&aim=x,y,z&fov=n` for other lenses.
- **In the game** (dev server, real single-player mode, events through the real event
  bus): High on native WebGPU and Low with `forceWebGL=1`, no console errors on either; a
  live quality change rebuilt the scene and leaving the theme released its canvas.
  `node scripts/validate-all-themes.mjs --theme crystal-cave` against the same server —
  PASS, 0 lifecycle failures, 0 console errors (activation, teardown, re-activation).
- **Phone emulation**: `scripts/validate-mobile-webgl2.mjs --theme crystal-cave` (software
  WebGL2, 390 × 844 and rotated) — PASS at Low and at Minimal. The first Low run was
  recorded as failed because the software browser did not close within the harness's 5 s
  while other jobs were loading the machine; no theme error was logged, and the re-run on
  a quieter machine passed, as did Fall beside it as a control.
- **Build**: `npm run build` — boot closure OK; the theme chunk is 74 kB before gzip and
  `cavern.glb` is emitted beside it. IP-string, Pages-artifact, release and perf-budget
  gates pass.
- **Static checks**: lint ratchet at its baseline (no new errors), type check, theme
  lifecycle audit, dependency boundaries and architecture fitness pass.
- **Tests**: 189 tests in five suites under `tests/unit/crystal-cave-*.test.js` — the
  director (69), the asset pack and its manifest (17), the world, stage and crystal
  geometry built from the real GLB in Node (25), the post chain (18) and the theme
  adapter (60). A full run on the final code (`npx vitest run --maxWorkers=6`, other
  sessions loading the machine): 6,449 tests, 6,444 passed, 3 skipped, and three
  wall-clock failures outside this theme — `odyssey-forest` (300 ms bake budget) and
  `odyssey-forest-lever` (10 s hook), which fail identically on an untouched main
  checkout under the same load, and a timeout in `stellar-drift-reactions`, which passes
  when run alone.
- **Icon**: `crystal-cave-theme-icon.png` is a frame of the rebuilt scene in the house
  style (512 × 512 circle), from
  `?effect=crystal-cave&t=14&orbit=0&hud=0&quality=Ultra&view=icon&event=double&eventAge=1.9`,
  checked at the picker's 80 px beside its neighbours.

### Frame cost (indicative readings, not a budget)

An uncapped-frame-rate probe of the playground effect (vsync off, 1584 × 813, pixel
ratio 1, six seconds, other sessions using the machine): about 4 ms a frame at High on
the RTX 3070 Laptop GPU, and 11–13 ms a frame at Low, Medium and High on the laptop's
integrated Radeon. These are single readings from a scratch instrument on a shared
machine, so by ADR-0016 they may not be quoted as a budget or a comparison. The theme
perf lane was not run. No measurement exists for a phone.

## Known limits

- The crystals show the rock and the pool behind them (from High down to Medium) but not each
  other: one draw holds every stone, and the frame copy it looks through is taken before it.
- The baked light is fixed to the authored layout. The crystals that sprout during play
  add their own glow and pulses but cast no light on the rock.
- The skylight's shaft is analytic: what stands in front of it cuts it, but nothing shadows it
  from inside the chimney.
- Portrait is the landscape cave seen through a wider lens: the two hero clusters sit at
  the edges of the frame.
- Low and Minimal have no mirror: the far water carries a painted path of light instead
  of a reflection.
- Nothing here was measured on a physical phone or with the theme perf lane.
