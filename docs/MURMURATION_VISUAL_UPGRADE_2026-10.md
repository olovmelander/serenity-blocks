# Murmuration — a swarm of light in the night (formerly Electric Dreams V3)

Implemented 2026-10-08 on `feature/murmuration-masterpiece`, with Three.js 0.186.1. This is
an upgrade in place, not a rebuild: the theme keeps what it was — a swarm of luminous motes in
a nebula that reacts to play and gathers into figures — and its orchestrator, camera director,
post stack and library of 28 formations. What changed is how the swarm moves, how it is drawn,
what it flies in, and what play does to it. The theme was then renamed throughout: its id
(`electric-dreams-v3` became `murmuration`), its folder and files, its song, its icon and its
Odyssey orb. The old id and the old track key still resolve, so a saved selection, an earned
unlock and an Odyssey completion carry over ("The rename", below). This document records the
shipped design and what was verified. It is a reference, not a backlog.

## What was wrong

![Before: idle, the game-over heart, a galaxy](murmuration-captures/before.webp)

Captures of the theme as it stood on `main` (182ebd19), High, WebGPU:

- The motes were reborn at one point in the middle of the frame, so the centre was a blown
  white blob; each mote had its own random colour, and three random colours average to
  lavender. The sky was a flat bright purple, so nothing could glow against it.
- The "turbulence" was three sine waves indexed by mote number: neighbours moved unrelated to
  each other, so the mass never flowed.
- Formations sat on golden-angle lattices and drew moiré bands; every figure was centred
  behind the board card, which hid its middle.
- Every gameplay force started from the centre of the screen, whatever happened on the board.
  The heart at game over was subscribed to `EVENTS.GAME_OVER`, a key that does not exist, so
  it never played. Combo reactions read the COMBO event's cascade depth, which is rarely
  above one in ordinary play.
- The filmic curve ran per channel and bleached any bright saturated light to white. The mote
  material's light was added twice (diffuse and emissive).

## The picture

![At rest](murmuration-captures/rest.webp)

Night, a few stars, a dim nebula. A ring of light turns slowly round the place where the board
stands: tens of thousands of motes, each a short streak in the direction it is moving, in bands
of mint, cyan, violet and rose. The ring is not even. It is made of ribbons that leave a few
slowly wandering sources, wind round the gyre and fade into the dark, with dust between them;
it leans out of the screen plane, so one wing swims toward the lens and softens. Over a minute
it changes shape and over several minutes it changes colour.

![In game](murmuration-captures/ingame.webp)

## The one idea

Every mote reads the same velocity field and is carried by it. Nothing looks at its
neighbours, and that is what makes forty thousand of them move like one body.

The field (`sim/flow-field.js`, `sim/fluid-particles.js`) is:

- **A gyre** — differential rotation about the view axis, faster toward the centre, an ellipse
  fitted to the frame.
- **Soft walls** that keep the swarm an annulus with the board in its hole. Each mote has its
  own idea of where the walls are, so the rim frays instead of drawing an ellipse.
- **Shear waves** — seven transverse plane waves in two octaves (Kraichnan's kinematic
  turbulence). Each octave is divergence-free: it folds the swarm and does not clump it. The
  fine octave is sampled at a point carried by the coarse one, which bends its fronts into
  eddies. Near a wall the wave component that heads out of the annulus is trimmed, so the flow
  slides along the wall instead of piling motes against it.

A mote's velocity relaxes onto the field (1.7 s⁻¹), which is why a push from play decays back
into the flow instead of ringing.

A divergence-free field keeps a uniform cloud uniform, and a uniform cloud is fog. So 78% of
the motes are reborn at one of six sources and live 12–30 seconds, burning brightest as they
leave and cooling all the way down: each source trails a ribbon with a bright head and a tail
that fades out, and the lanes between ribbons stay dark. The rest are reborn anywhere in the
annulus as dim dust. A dying mote has already faded to nothing, so rebirth is never seen.

The same arithmetic runs in a WebGPU compute pass and, for the WebGL2 backend, in
`stepCPU()`. The CPU step costs less than the one it replaces (figures under Verification): it
prepares the waves once per step, reads a cosine table, and avoids `Math.hypot`.

## Drawing a mote

`rendering/fluid-particles-renderer.js`. One camera-facing quad per mote, additive, read
straight from the simulation's buffers.

- **Colour by place.** A mote looks its colour up in a cyclic eight-stop palette by where it
  is (and how old it is along its ribbon), not by which mote it is. Neighbours share a hue, so
  colour runs through the swarm in bands. A third of the cycle spans the frame, so the swarm
  is never a rainbow; the phase drifts with time and steps on by 0.17 with each level.
- **Trail.** The mote draws the path it has just flown: its head on the mote, a tail behind
  it that thins and fades (a comet, not a capsule), giving part of the extra area back in
  brightness. (Until 2026-10-21 a symmetric capsule; see the silk pass below.)
- **Focus.** A thin-lens blur circle from the distance to the focal plane; a defocused mote
  becomes a soft disc dimmed by its area and draws no trail. Kept small: a hard-rimmed disc
  repeated tens of thousands of times reads as scales.
- **Pixel floor.** A mote smaller than about a pixel keeps its energy at one pixel instead of
  shimmering.
- **Heroes.** About one mote in 150 is larger and carries a four-point glint.
- **Total light is a budget.** `swarmLook()` fixes count × area × exposure per tier. The first
  native capture, at 110,000 motes with exposure set per mote, was a glowing slab.

The post stack (`post/render-pipeline.js`) applies the filmic curve to the brightest channel
and carries the other two by ratio, so a hue keeps its hue up the shoulder and only light
several stops over white burns out. Bloom is selective (emissive target) on WebGPU; without
MRT its threshold is lifted clear of the sky. Without a post stack (Minimal) the renderer
tone-maps instead.

## The sky

`rendering/nebula-volume.js`. Dark on purpose: the swarm is the light source. A deep indigo
ground; emission nebula from domain-warped value-noise FBM, gathered into a diagonal band and
lit in the two hues the swarm is wearing; dust lanes; two layers of stars that shift against
each other as the camera moves. Each FBM octave is turned as well as scaled (octaves that
share the lattice's axes add up to straight-edged shapes), and every noise helper has a layout
so the builder emits real WGSL functions.

## Event language

`composition/play-director.js` stages the bus events of one lock into at most one `lock` and
one `clear` per frame, with the true consecutive-clear combo from `ComboTracker`.
`composition/swarm-show.js` decides what the swarm does. It uses no timers: delayed steps sit
in a queue on the show's own clock, so a capture replays a moment exactly and stopping the
theme leaves nothing scheduled.

| Moment | What the swarm does |
|---|---|
| Lock | A hairline ring of light leaves the piece's place on the board and crosses the swarm in about a second; the lens takes a tap |
| Hard drop | The same, harder and faster; the lens pushes in |
| Clear, 1–3 lines | A tall elliptical ring: its sides leave the board sideways as near-vertical fronts across both wings. Three lines also draw a formation |
| Four lines | Two rings and a swirl, the sky lights, the swarm gathers into a formation for 4.5 s |
| T-spin | Two counter-turning eddies at the piece, and a knot (trefoil, infinity, Möbius or vortex) |
| Perfect clear | The swarm is drawn in to a point for 0.4 s, then blooms into a lotus, sunflower or snowflake |
| Combo | Each step shoves the gyre; the swarm speeds up and turns toward gold with the chain's length. Four in a row draws a formation, seven a stronger one |
| Level up | The palette steps on; a slow wide ring |
| Game over | One heart, centred, held until the next run starts |

A ring is drawn in the simulation: a wave impulse has a radius that grows each step, and a mote
it crosses is pushed and lit. Two things make it read as a ring. Depth counts for 0.3 in a
wave's distance, because the swarm is a thick tilted disc and a spherical shell would cross it
at a different screen radius for every depth. And the light is 0.16–0.4 units wide and gone in
two frames: the swarm is only nine units tall, and a ring a unit wide lights a fifth of it at
once and reads as nothing in particular.

**Formations.** On a frame with room either side of the boards, a figure is drawn as a
mirrored pair flanking them (a figure centred behind the card is half hidden by it). On a
phone, or with boards across the frame, one centred figure. The heart is always one. Solids
turn about their vertical axis; flat figures sway. Targets are fitted to the frame and each is
scattered by 0.14 units, which turns the lattice moiré into grain. A figure's hue runs up it
and out from its middle, measured in the figure's own half-size: every figure is the same
smooth gradient whatever size the frame fits it to, a mirrored pair is coloured alike, and a
combo's gold does not wash it out. The dust keeps flowing behind a figure drawn for a play. A
formation of lesser priority never interrupts a greater one mid-hold, and nothing re-rolls a
figure that is still arriving.

Settings: `backgroundComboEffects` off drops the reactions (the palette still follows the
level); `pieceLockRipple` off drops the lock rings; reduced motion keeps the swarm and stills
the lens.

A quality tier changed while the theme runs is applied at the next frame: the sky, the swarm,
the post stack and the show are rebuilt on the renderer and canvas already in use, and the
level's palette and a held heart carry over. A render-scale change, including the game's
adaptive downscale, re-reads the pixel ratio the same way. Until now the theme read its tier
and pixel ratio once, when it started, and kept them until it was restarted.

## Tiers

| Tier | Motes, WebGL2 (CPU) | Motes, WebGPU | Post | Bloom | Sky |
|---|---|---|---|---|---|
| Minimal | 5,000 | 9,000 | none (renderer tone-map) | – | 3 octaves |
| Low | 12,000 | 20,000 | on | whole frame, threshold 0.55 | 3 octaves |
| Medium | 25,000 | 36,000 | on | selective on WebGPU | 5 octaves |
| High | 45,000 | 60,000 | on | selective on WebGPU | 5 octaves |
| Ultra | 65,000 | 90,000 | on | selective on WebGPU | 5 octaves |
| Extreme | 90,000 | 130,000 | on | selective on WebGPU | 5 octaves |

More motes are smaller motes (size ∝ count^−0.36, between 0.5 and 1.5) at the same total
light. On a frame narrower than the authored swarm (a phone) the swarm becomes a tall loop,
and exposure and size fall with how much it is crowded.

## Name and icon

The theme is **Murmuration**: the word for a flock that moves as one body and draws shapes in
the sky, which is what the theme is. "Electric Dreams V3" named a version of the code; the new
name says what the player sees.

### The rename

The name changed everywhere the theme is referred to, not only where a player reads it:

| What | Was | Is |
|---|---|---|
| Theme id and container | `electric-dreams-v3`, `#electric-dreams-v3-theme` | `murmuration`, `#murmuration-theme` |
| Folder, module, class | `src/themes/electric-dreams-v3/electric-dreams-v3-theme.js`, `ElectricDreamsV3Theme` | `src/themes/murmuration/murmuration-theme.js`, `MurmurationTheme` |
| Post stack | `V3PostPipeline`, `getV3PostProfile`, `V3_POST_PROFILES` | `SwarmPostPipeline`, `getSwarmPostProfile`, `SWARM_POST_PROFILES` |
| Icon (both copies) | `electric-dreams-theme-icon.png` | `murmuration-theme-icon.png` |
| Song | "Electric Dreams", `electric-dreams.mp3`, track key `ElectricDreams` | "Murmuration", `murmuration.mp3`, `Murmuration` |
| Odyssey orb 54 | "Electric Dreams": "The dream slows for one deep breath. …" | "Murmuration": "A flock of light wheels around the board and the pace slows for one deep breath. …" |
| Playground effect | `electric-dreams-fluid` | `murmuration` |
| Console helper | `window.electricDreamsV3` | `window.murmuration` |
| Tests | `tests/unit/electric-dreams-*.test.js` | `tests/unit/murmuration-*.test.js` |

The song file's embedded title was rewritten too (the ID3 title frame; the audio bytes are
byte-for-byte the same, and the frame that records where the recording came from is
untouched). `public/assets/music/songs.json` was regenerated with `generate-songs.js`.

What a player already has still means this theme:

- `RETIRED_THEME_IDS` in `src/themes/theme-registry.js` maps `electric-dreams-v3` to
  `murmuration`, as it already does for two earlier renames. Everything that reads a saved
  theme id goes through `resolveThemeId`: the saved background theme (healed and written back
  when settings load), the collection's grants and seen marks, Odyssey completions, the theme
  manager's switch, the music catalog.
- `RETIRED_TRACK_KEYS` in `src/core/progression/theme-music-catalog.js` maps `ElectricDreams`
  to `Murmuration` (a track key comes from its song's title, so a retitled song gets a new
  one). `resolveMusicTrackKey` is applied where a saved key enters: when settings load (healed
  and written back), in the owned-music preference that cloud merges use, and in
  `SoundManager.setTrack`.
- The frozen `V2_LEVEL_THEME_IDS` table in `src/core/odyssey/odyssey-progress-schema.js`
  keeps `electric-dreams-v3`. It stamps very old saves with the id of their time, and the
  collection resolves it like any other saved id.

One change is behaviour, not a name. `OdysseyMode` lists the themes that get a longer loading
budget when an orb opens, and that list named `electric-dreams`, an id retired long before
this work, so the orb never got the budget meant for it. It now names `murmuration`: up to
0.9 s more blackout hold on the way in and 0.8 s on the way back, used only if the theme is
slow to be ready.

Left as written, on purpose: dated records. The audits, plans, sweeps, logs and evidence
captures under `docs/`, everything in `docs/archive/` and `reports/`, and the recorded fleet
run in `docs/theme-screenshots/results/electric-dreams-v3.json` describe the theme as it was
on their date under the name it had then; two of them also name the original
`electric-dreams` theme, deleted long ago, which is a different thing. `CREDITS.md` lists the
song under its new title with the old one beside it.

The icon is a frame of the swarm itself through the playground's icon lens. In a square frame
the swarm fits itself to a near-round ring, so the whole figure is in the circle:

`/playground.html?effect=murmuration&quality=Ultra&hud=0&t=40&icon=1&tune=span:0.62`

captured in a 720 × 720 window on WebGPU (`span` widens the palette across the frame, so the
icon carries both the cyan and the rose), given a colour lift (saturation 1.22, contrast 1.14,
brightness 1.08) and baked as a 512 px circle on a transparent ground. The same file is kept
at `public/assets/themes/murmuration-theme-icon.png`. It was chosen from fourteen framings;
at the picker's 80 px, beside its neighbours (fourth from the left; the old icon is third):

![The icon at picker size](murmuration-captures/icon.webp)

## What changed outside the theme folder

- `src/themes/theme-registry.js`: the entry (id, name, module, icon) and the retired id.
  `src/ui/serenity-hub/ThemesTab.js`: the fallback glyph key follows the name (the old key,
  "Electric Dreams", never matched the old name).
- The rename's other edits: the music catalog and its retired track key, the settings loader,
  the owned-music preference and `SoundManager.setTrack`; the Odyssey orb's name and
  description, the chapter's theme list, the accent-colour table and the heavy-theme list;
  `index.html`'s container; `scripts/lib/mobile-webgl2-validation.mjs`; and the comments in
  other themes that say which of this theme's files they were forked from.
- `src/playground/effects/murmuration.effect.js`: the effect now mounts the theme's
  own camera, show and tiers, replays the simulation in fixed steps for `?t=` captures, and
  takes `board`, `event`, `eventAge`, `combo`, `level`, `shape`, `strength`, `twin`, `demo`,
  `icon` and `tune`. `src/ui/url-parameters/playground-parameters.js` lists them.
- `sim/fluid-emitters.js` is gone (the show replaces it). `tests/unit/event-contract.test.js`
  lost its three rows for this theme: the dead `EVENTS.GAME_OVER` / `EVENTS.GAME_START`
  references are replaced by the window's `gameOver` and `startGameWithMode` events.
- `materials/tsl-noise-lib.js` is gone too: nothing in the theme reads it any more (the sky has
  its own laid-out helpers). The Starlight, Himalayan Peak and intro copies are separate files;
  their headers still name this one as their origin.
- The TSL skill's gotcha table (both copies) gained three rows: the doubled light of a
  diffuse-plus-emissive emitter, the total-light budget, and making a wave read as a ring.
- Tests: see below.

## Verification

The upgrade was verified on `main` at c8b98ec5, before the rename, under the theme's old id;
that is what the bullets below record, with the file names and counts of that moment. The
rename was then made on `main` at b1fff5f6 and verified again from the top: see "After the
rename" at the end of this section. For the merge the branch was brought onto `main` at
dcbf841b (two more theme rebuilds; six shared files re-applied on top of them).

- Unit tests: seven new files (the show 31, the play director 22, the swarm on the CPU 27,
  layout and tiers 22, the flow field 11, the theme's events and lifecycle 19, a tier or
  render scale changed while running 5) and three updated ones
  (`theme-async-resource-retirement` rewritten for the show's queue, the renderer test for the
  native counts, the event-contract allowlist shrunk by this theme's three rows). The 14 files
  that test this theme hold 199 tests. With every other test file that reads the theme
  registry, the theme icons, the playground or URL parameter catalogs or the portable-renderer
  lists, that is 44 files and 860 tests, all passing.
- Whole suite, run while other sessions loaded the machine: 710 files and 9,813 tests; 705
  files passed. Four of the five that did not fail only under that load and pass when run on
  their own: an Odyssey bake test with a 300 ms budget and three tests that read the source
  tree (among them the URL parameter catalog test, which also passes in the 44-file run
  above). The fifth, one test in `odyssey-level-briefing.test.js`, expects `250,000` and gets
  `250 000` on this Swedish-locale laptop, and fails the same way on the untouched main
  checkout.
- Gates: typecheck; lint ratchet (780 errors against a baseline of 807; the theme's folder,
  its playground effect and its tests lint clean, and the baseline is left as it is); theme
  lifecycle audit; dependency boundaries (1,332 modules); production build with the
  boot-closure guard; IP-string gate; Pages artifact check; release gates — all pass.
- Shader generation without a device: before the first GPU slot, the compute pass, the mote
  material and the sky were built to WGSL in Node through the backend's node builder, with no
  TSL warnings. Reading that output is what showed the mote's light being added twice.
- Playground captures on WebGPU (RTX 3070 Laptop): seven batches, 97 frames in all, none with
  a console warning or error. The last batch is 14 frames, taken after the last change to a
  shader: four lines at 0.45 s and at 3 s; a T-spin's knot; game over, in a wide frame and in
  a 405 × 720 one; a held galaxy in both; a cube held through a chain of five; a perfect
  clear's snowflake; a butterfly at level 4; rest; formations at Minimal and at Low; and a
  torus at Medium on the forced WebGL2 backend. The frames with no formation in them (a hard
  drop, a two-line clear, a chain of six, level 4, the tiers at rest, the icon framings) are
  from the fourth batch; the shader changes after it alter only how a held formation is
  coloured and lit. Earlier batches also covered a soft lock and a level-up.
- WebGL2 on a CPU rasteriser (SwiftShader, no GPU): the playground at rest, with the board,
  and through each event; and the real game at Low, where a `gameOver` raised the heart and
  held it, and where the tier was changed from Low to Minimal and back and the adaptive
  downscale took the pixel ratio from 0.9 to 0.68. This was the first place the theme's
  shaders ran, and each later change was tried here before it took a GPU slot. It runs at
  about 2 fps, so it is a check of function, not of feel.
- In the real game on the GPU (Electron, dev server, single player, High), five runs, the
  last with the code as it stands: the theme starts on WebGPU with 60,000 motes in the compute
  pass and selective bloom, fits the swarm's hole and the twin layout to the live board, takes
  bus-injected hard drops, locks, clears, a chain of four and four lines, and lets go of its
  canvas when another theme takes over. In the last run the tier was changed five times while
  it ran (Medium 36,000 motes, Minimal 9,000 and no post stack, Low 20,000 without the
  selective bloom, Extreme 130,000, back to High), each on the same canvas, and an adaptive
  downscale took the pixel ratio from 1 to 0.75. No console warnings or errors beyond the
  game's own line announcing that downscale. A synthetic `gameOver` raised the heart; in one
  run it was still held when the run ended, in the others the still-running game's next lock
  had released it, as designed.
- Faults the checks caught: a helper agent writing the tests found that the lock which
  releases the game-over heart reset the play director from inside its own flush (dropping a
  clear staged with that lock), that a T-spin triple never drew its knot, that a refused
  formation request still used up the "not twice running" roll, that a level-up's wave ignored
  the reactions setting, and that tier names matched prototype keys. All are fixed and
  covered. The first native capture showed the swarm as a slab of light (exposure was set per
  mote, so five times the motes was five times the light) and the generated WGSL showed the
  mote material adding its light twice; both are fixed as described above. Captures of a
  formation held through a combo showed it washed pale, and of any formation a speckle of
  every hue: a formation is now coloured by place in the figure. And checking this record's
  own claim that the theme "survives a live quality change" showed that it survived by
  ignoring the change (as the old theme did); it now applies it.

**After the rename** (on `main` at b1fff5f6, the code as it stands):

- Unit tests: the theme's files are now `tests/unit/murmuration-*.test.js`, with one more,
  `murmuration-rename-migration.test.js` (7 tests): the registry publishes one id and resolves
  the old one; the song is retitled and the old track key still selects it; a saved background
  theme and a saved track are healed on load and written back; an owned track stays owned
  through a cloud copy that names the old key; a collection grant and a seen mark move to the
  new id; an Odyssey completion recorded under the old id, or stamped from the frozen table,
  still counts; the orb carries the new name and no level names the old one. The 17 files that
  test this theme, its song and its events hold 220 tests, all passing.
- Whole suite, three runs: 742 files, 11,633 tests. In the run with the machine to itself, 741
  files passed and the one failure was the Swedish-locale number test described above. The two
  runs made beside other work also failed five and ten timing-sensitive tests in files this
  change does not touch (Odyssey bakes with time budgets, a bot-timing suite, two theme
  suites); all of those pass when run on their own.
- Gates: typecheck; lint ratchet (710 errors against a baseline of 807; every file this change
  touches lints clean except `scripts/lib/mobile-webgl2-validation.mjs`, whose six errors are
  not on the line changed there); theme lifecycle audit; dependency boundaries (1,406
  modules); production build with the boot-closure guard; IP-string gate; Pages artifact
  check; release gates — all pass. The built game contains `theme-murmuration-*.js`,
  `murmuration-theme-icon-*.png` and `murmuration.mp3`, and the old names only where they are
  meant to be: `electric-dreams-v3` twice (the retired id and the frozen save table) and
  `ElectricDreams` once (the retired track key).
- The song file: the title frame reads "Murmuration"; the SHA-1 of the audio after the tag is
  the same before and after, and so is the file's length.
- The playground effect under its new id: on WebGPU, rest, four lines at 3 s and game over; on
  the forced WebGL2 backend, a held torus; first on the software rasteriser. No console
  warnings or errors.
- The real game on the GPU under the new id: the event script, two live tier changes and the
  adaptive downscale, as before, with the same result.
- An old save in the real game, on the software rasteriser and on the GPU: settings stored
  with `backgroundTheme: 'electric-dreams-v3'` and `musicTrack: 'ElectricDreams'`, and a
  collection that earned the theme under its old id, then a normal start with nothing
  unlocked by parameter. The settings come up as `murmuration` and `Murmuration` and are
  written back that way; the theme is owned under either id while a theme the save never
  earned is not; selecting the background by its old id starts `MurmurationTheme` in
  `#murmuration-theme` (60,000 motes, compute, on the GPU); and the track playing is
  `/assets/music/murmuration.mp3`. No console warnings or errors. (The first software run
  failed for an unrelated reason: the dev server's module cache was cold and the theme's
  import ran past the theme manager's 20 s limit. It passed on the next run.)

Not checked after the rename: the Odyssey orb played in the campaign (its name, description
and theme id are covered by tests; the longer loading budget it now gets is read from the
code, not timed); a Steam cloud merge with a real cloud copy; an installed build updating
over an older one.

Observed, not measured (other sessions held the machine's CPU and GPU throughout): the whole
game at 1584 × 813 on the RTX 3070 ran at about 129 fps on a 120 Hz display at High (frame
interval p50 7.6 ms, p99 at most 15.9 ms through the event script, two runs). The playground's
GPU timer, which covers only some passes and is a floor at best, read 1.6 ms (p95 2.8) at High
and 2.3 ms (p95 4.1) at Extreme at 1280 × 720, with the compute pass under 0.1 ms. The CPU
step, two runs each on the same loaded laptop: 12,000 motes 1.5–1.7 ms (2.6–3.5 ms before);
45,000 motes 5.3–9.5 ms (9.2–12.1 ms before).

Not verified: GPU cost per tier through the theme perf lane (ADR-0016); the integrated GPU;
physical phones; a real top-out (every game over here was a synthetic `gameOver` event in a
game that kept running); local multiplayer,
online and Infinity layouts in a capture (the routing by player and the board span are
unit-tested only); the Odyssey level that uses this theme; reduced motion in a capture;
sessions of several hours; a tier change in the middle of a combo or with a formation held
(the swarm starts again from its opening composition; only the level's palette and a held
heart are carried over). `docs/theme-screenshots/` still shows the previous artwork (a fleet
capture writes it).

A limit the captures show: in a phone-shaped frame the board covers most of the frame, so a
centred formation, the game-over heart included, is mostly behind it and only its edges are
seen. Nothing was done about that here.

## Reproduce

Run `npm run dev:playground`, then:

`/playground.html?effect=murmuration&t=40&quality=High&board=1`

Add `event=lock|drop|clear|quad|twist|perfect|levelUp|gameOver` with `eventAge=<s>` (and
`lines=<n>`, `row=<r>`, `u=<0..1>`), `combo=<n>`, `level=<n>`, `shape=<name>` (with
`strength=`, and `twin=0` for one centred figure). `demo=1` (without `t`) plays a looping
script. `noPost=1` shows the raw scene; `forceWebGL=1` uses the WebGL2 backend;
`tune=key:value,...` overrides look constants for an A/B capture (the keys are listed in the
effect's header). With `t=` the simulation is replayed from its first frame in fixed steps
(30 s by default; `tune=lead:<s>` changes it), so a URL is the same picture every time.

In the game the console helper is `window.murmuration`: `shape(name, strength)`,
`roll()`, `release()`, `list()`, `state()`.

## Captured previews

![Hard drop, a two-line clear, four lines at 0.45 s and 3 s, a T-spin's knot, game over](murmuration-captures/events.webp)

![A chain of six, level 4's palette, a held galaxy](murmuration-captures/looks.webp)

![Minimal, Low, Extreme, and High on the WebGL2 backend](murmuration-captures/tiers.webp)

![A phone-shaped frame: at rest and at game over](murmuration-captures/portrait.webp)

![A perfect clear's snowflake, a cube held through a chain of five, a butterfly at level 4; a star at Low, a lotus at Minimal, a torus at Medium on the WebGL2 backend](murmuration-captures/formations.webp)

![The real game three seconds after a live tier change: Medium, Minimal, Low, Extreme](murmuration-captures/live-tiers.webp)

## The silk pass: trails, the turn, a sunset for heat, a sky the swarm lights (2026-10-21)

Up close the swarm read as texture rather than as light. Most motes sat half out of focus (the
lens was shallow enough that a typical mote was a soft disc a few pixels wide), the streak drew
that disc out into a flat-topped slab, and at a long chain the whole swarm was a field of pastel
bricks with red and blue fringes on every edge. Heat mixed cyan with gold, which is grey half way,
so a chain bleached the swarm to cream instead of warming it. The sky was soft blue smoke that
nothing in the swarm touched. Before and after: `murmuration-captures/silk.webp` (rest, a chain of
six, a two-line clear, then 1:1 crops at 1080p); the new looks: `murmuration-captures/heat-and-sky.webp`.

- **Motes are finer, sharper, and draw silk.** `BASE_PARTICLE_SIZE` 0.042 → 0.023, with the light
  budget raised to match (`LIGHT_UNIT` 22 000 → 56 000; the swarm's total light is about 0.8 of
  what it was, spread over finer motes, so the lanes between the ribbons stay dark). The lens is
  narrower (`aperture` 0.005–0.007 → 0.002–0.003 by tier, `maxBlur` unchanged), so only the wing
  that swims toward the lens and the strays near it go to bokeh. Each mote draws the path it has
  just flown: the quad sits half a trail behind the mote, the head is a round point on the mote,
  and the tail narrows to `vTrail` radii (never under about a pixel) while its light falls away
  (`TRAIL_CAP` 12 radii, `stretch` 0.06–0.14 s by tier). A mote more than a little out of focus
  draws no trail at all (`sharp`): a blurred disc dragged along its path was the slab.
- **The turn.** A murmuration's signature, a ripple of banking that runs through the flock. Every
  `TURN_PERIOD` (6.5 s) a bent front crosses the swarm from a new bearing in about four seconds;
  the motes it reaches swing their trails off their line of flight (left or right, by the wave)
  and catch the light (`crest`, about 0.75 units wide), and those it has just passed are a shade
  darker for a moment (`wake`), so it reads as a fold travelling through the body. Renderer only
  (the simulation is untouched), half strength in a formation, `uTurn` gates it
  (`tune=turn:0` in the playground). It is a slow local sweep, not a frame-wide flash.
- **Heat is a sunset.** Each mote's hue now turns toward its own fire (ember, amber or gold by
  place) the long way round the wheel: cyan through blue, violet and rose to fire, never through
  green or grey (`murm_turnHue` in the shader; `turnHue` in `swarm-palette.js` is the same in JS).
  How far is `heatWarmth(heat) = (0.9 · heat)^0.65`: a chain of three is blue-violet, six rose,
  nine fire. The board's halo, the nebula's tints and the swarm's light on the dust turn with it.
- **The sky has structure, and the swarm lights it.** In the nebula (High detail): bright threads
  read from the cloud squeezed along the band, so they run as long strands (`(1 − |2n − 1|)^12`),
  dark threads in the dust, and extinction (`exp(-tau)`) drawing the dust's edges instead of a
  threshold; a third, fine layer of stars thickens along the band. Round the swarm, a faint glow
  in each wing's own colour (`uWingA`, `uWingB`, set by the show where the renderer colours the
  middle of each wing), strongest over the ring of the swarm and weaker in the board's hole,
  brighter where there is gas to catch it.
- **Less chromatic aberration.** The tiers' base offset is about a third of what it was
  (High 0.0034 → 0.0012): at 1280 px the old value split every one-pixel star and mote into three
  at the frame's edges. A lock's flick of colour is 0.002 (hard drop 0.0035), was 0.008 (0.012).

Verification (playground, this machine's GPU, WebGPU unless noted, `board=1`, `t=40`): rest,
chains of two, three, six and nine, a lock, a hard drop, a two-line clear, four lines, a perfect
clear, a held galaxy and the game-over heart at High; Minimal, Low and Extreme; the WebGL2 backend
(`forceWebGL=1`) at rest and at a chain of nine; a 390 × 844 portrait frame at rest and at a chain
of nine; a time series across one turn, with an amplified difference against `tune=turn:0`.
Consoles clean. In the real game (single player, High, WebGPU, 60 000 motes): the theme boots and
runs with nothing in the console but the adapter's power-preference note, and the swarm reads as
in the playground behind the live card. Tests: a new shader gate,
`tests/unit/murmuration-shaders.test.js` (the swarm, the sky and the post output built through the
WGSL and GLSL builders at High and Minimal; it also rejects a laid-out helper whose parameter is a
reserved word — the first `murm_turnHue` took `from`, which WGSL reserves, and the swarm drew
nothing), and `tests/unit/murmuration-palette.test.js` (the turn of hue never passes through green
or grey; the halo, tints and wings warm with a chain). The theme's 13 test files and the two shared
ones that cover it pass (262 tests); the lint ratchet is at its baseline; `npm run build` passes.
Four unrelated suites fail the same way on `origin/main` on this machine (among them a number-format
locale in the records view and a symlink permission in the recorder test).

Not done: a perf-lane reading (the trail quads are longer, but the motes are smaller and fewer
pixels are covered by out-of-focus discs; the sky adds one three-octave noise read and one star
layer on High); a physical phone; the theme icon still shows the old look.

## The living pass: moods, an instrument for every event, the wings and the roost (2026-11-20)

Built on `feature/murmuration-living` (worktree `../serenity-blocks-murmuration`), three 0.187.0.
The silk, the sunset of a chain and the chain's own figure are kept as they were; this pass adds
what the audit found missing.

### What was weak

Captures of `main` (rest at four times, every event, the tiers, a phone frame):

- **The flock was one shape for ever.** Its colours drifted and its ribbons wound, but the
  silhouette was always the same ring round the board: no stretching, parting or gathering, the
  very thing a murmuration is known for.
- **Every event was the same instrument.** A lock, a hard drop, a clear, a back-to-back and a
  level-up were each a hairline ring in the simulation whose light was gone in two frames; in a
  still, and mostly in motion, a lock and a level-up could not be told from rest.
- **The big moments had no identity.** Three lines and four lines rolled a figure from the same
  pool of 25 (a cube, a pyramid, a lightning bolt among them). The perfect clear's "gold" figure
  came out magenta. The game-over heart stood behind the board card.
- **The sky was empty**: a few stars and blue smoke at the frame's edges, and nothing ever
  happened in it.
- **A phone** showed a sliver of the flock and none of its figures: all of it behind the card.

### Moods: the flock is never one shape for long

![The five moods and a shooting star](murmuration-captures/living-moods.webp)

`composition/swarm-moods.js`. Five moods turn on the shared mood clock (105 s a mood, resting
on each before it melts into the next) in every mode; a level-up moves the flock one mood on.
A mood is numbers: the flock's **form**, how it flows, how its motes are drawn, and its sky.

| Mood | The flock | The sky |
|---|---|---|
| wheel | the ring round the board, as the theme has always opened | as it was |
| wings | parts above and below the board into a wide flat eye, each side its own colour | more stars, a dusk glow low in the frame |
| drift | gathers to one side as a dense bulb and trails a tail; the side it favours wanders | violet wisps |
| gale | fast, frayed, many-coloured: the gyre races and the eddies tear the ribbons | crisp |
| veil | slow, wide and thin: long silk in two neighbouring hues | the most stars, the most gas |

The form is the simulation's outer wall written as a closed form of the angle round the board
(`formRadius`: a base and four lobe weights; one lobe leans the flock to a side, two part it).
A wall alone was not enough: motes funnelled through a narrow place stayed against the inner
wall, and the flock collapsed into a stream. So the **gyre follows the form**: each mote keeps
its share of the way from the inner wall to the outer one as it goes round (a radial velocity of
`omega × share × dR/dθ`), and rebirths and sources stay inside the form too. The same arithmetic
runs in the compute pass and in `stepCPU()`. On a phone the two lobes lie above and below the
board, and the loop is taller, so its arcs show in the bands of sky the card leaves free.

### An instrument for every event

![Every event](murmuration-captures/living-events.webp)

`composition/swarm-fronts.js` and the mote shader. The simulation still shoves the flock; the
**light** is now a front of the event's own shape, read by the vertex stage from one table of
rows (ten fronts of four rows, live ones packed first, a loop to a count uniform: zero
iterations at rest). A mote a front reaches flares in the front's colour, banks, and glows on
behind it, so the eye is given a band to follow. Fronts are computed where a mote is *seen* on
the focal plane, so a ray stays a line through a flock nine units deep.

| Moment | Its instrument |
|---|---|
| Lock | a puff in the **piece's own colour**, leaving the card on the side the piece landed |
| Hard drop | a **chevron**: the bow wave the drop throws up and out; the lens takes the hit |
| Clear, 1–3 lines | a **ray for each line**, fanning from the cleared rows out through both wings, each at a height of its own: they can be counted |
| Back-to-back | the rays are **answered**: gold ones come back in from the frame's edges |
| Four lines | four rays, the swirl, the sky — and the flock spreads into two great **wings** either side of the board and beats them: the board is the body |
| Twist | a **pinwheel** of three arms unwinds from behind the board through both wings (two arms for a twist that cleared nothing), two eddies, a knot — or the held figure pirouettes |
| Chain step | a **fuse**: light runs down every ribbon from head to tail; the sunset and the chain's figure as before |
| Perfect clear | drawn in, then a gold ring through the whole flock, a **shower of shooting stars**, and a crown figure that is gold and **stays** gold |
| Level up | the new palette crosses the flock as **one wave** behind a bent front, and the mood steps on |
| Game over | the flock comes down to **roost** along the foot of the frame under a starrier sky; it lifts again by itself after 16 s, so no menu stands over a dead sky |
| New run | a fold of first light rises through the flock; from the roost it **lifts** in a rush |

Quick play is budgeted where the light is sent: each lock's puff is divided by what the last
ones were sent with (decaying over a second), so a lock a second is whole and a hard drop every
0.42 s never floods the flock (`event=drops` in the playground is that capture).

**The wings** (`fillWings` in `sim/shape-formations.js`): a bright arm and a fan of feathers
hanging from it, each feather a line with its motes dealt evenly along it (gotcha #1724). With
room either side of the boards the wings unfold from the card's edges out to the frame; without
(a phone, boards across the frame) a whole bird, body, head and tail, stands where the layout
puts figures. The simulation beats them (`setShapeFlap`: the beat runs out from shoulder to
tip). **The roost** (`fillRoost`) is authored to the frame, so it is the same bank on a wide
screen and a phone. Figures a flock would not draw (cube, pyramid, octahedron, hexagon, crystal
shard, lightning) are out of the pool play rolls from; they are still there by name.

**A phone's figure** now stands in the band of sky above the board (below it only when that
band is half as tall again: thumbs are below), instead of behind the card.

### The sky, and what happens by itself

More stars with a floor of about a pixel, a few bright ones with a soft glow and a thin glint,
wisps that lean to violet by the mood, a dusk glow low in the frame in some moods, and Minimal
(no post stack) sinks its own gas into the night with a toe, where it used to be a grey haze.
On a round of 41-second slots, a pure function of the clock (`happeningAt`): a **shooting
star**, a shower of five, a **great turn** (one fold of light sweeping the whole flock from end
to end, the same front as the level's wave with no change of colour) and a **falcon's stoop**
(a tight push steered through one wing with a silver flare; not under reduced motion, and not
while a figure stands or the play is hot).

Tried and dropped: a far flock crossing behind the wisps. As smoke it was a mauve smudge, as
points of light a patch of grain (gotcha #1772).

### Tiers, backends, phone

![Minimal, Low, the WebGL2 backend, and a phone at rest, at four lines and at game over](murmuration-captures/living-tiers.webp)

Every tier keeps every mood and every event; nothing here is gated by tier except what already
was (mote counts, post, sky octaves, the star glint on the high sky).

### Verification

- **Tests**: the theme's 15 files hold 218 tests (27 new in
  `tests/unit/murmuration-living.test.js`: the front table, the moods and their forms, the
  happenings' schedule at two frame rates, a front per event, the lock budget, the wings, the
  roost, the phone band, the steered push, and the CPU twin filling both wings of a parted
  form). 18 older tests were re-pinned on purpose: the heart is the roost, the light of a ring
  is a front, a level's palette snaps under its wave, a phone's loop is taller. The shader gate
  builds the swarm and the sky to WGSL and GLSL at High and Minimal. Typecheck, the theme's
  lint and the cross-theme gates (registry lifecycle, dual-state tripwire, URL parameter
  catalogue, camera breath, reduce flashing, the skill contract) pass.
- **Playground**, private headless Chrome, 30 fps, consoles clean: every mood, every event,
  the happenings, Minimal, Low, High and Extreme; the WebGL2 backend (CPU twin) at High, Medium
  and Minimal; 390 × 844; 1720 × 720.
- **The real game** (headless Chrome, single player, High, WebGPU, 60 000 motes, 30 fps): real
  hard drops, a four-line clear, a perfect clear and a level-up on the bus, a real top-out and
  the result screen. The wings spread, the crown bloomed gold, the mood stepped, the flock
  roosted and was in the air again 19 s later. Console: the two expected Steam cloud notes only.
- **Cost** (playground live, GPU timestamps, capped at 30 fps, 1920 × 1080, RTX, branch and
  `main` interleaved, two rounds of 16 s; noise about ±0.15 ms): High at rest 1.53 → 1.56 ms,
  High in play 1.79 → 1.70 ms, Low at rest 0.71 → 0.71 ms, Low in play 0.61 → 0.73 ms. No
  difference outside the noise.

Not verified: an uncapped measurement; the integrated GPU; a physical phone (and the real
phone layout: the band above the board is taken from the board canvas plus a card allowance);
local multiplayer and online layouts in a capture; sessions of hours. The theme icon and
`docs/theme-screenshots/` still show the earlier look.

Open calls for the owner: the roost replaces the game-over heart; the wings pass behind the
score panel on the right; the falcon's stoop reads in motion but not in a still; in a phone
frame the flock at rest is still mostly behind the card.

Playground: `event=lock|drop|clear|quad|twist|spin|b2b|perfect|step|levelUp|gameOver|gameStart|drops`,
`mood=<0..4>`, `color=<rrggbb>`. Console: `window.murmuration.mood(n)`.

## The flock, the well and the night (2026-12-16)

![Murmuration in flight, captured at 12 seconds](theme-screenshots/murmuration.png)

### Audit and direction

At fixed times, the original flock had convincing mass, especially where a whole bank of
motes changed direction. The five moods, the spring-driven formations, the turn to gold
during a chain and the final roost were worth keeping. Several other things were much
easier to see in the captures than in the code.

| What showed up in play | Change |
| --- | --- |
| The longest tails broke into dashes. At the bright end the cyan bank lost its texture. | Keep individual points inside the fast streaks. Let narrow threads cross the open spaces. Vary light and hue across each fold and ease down exposure when the particles pack into a figure. |
| Faint dust disappeared into black. The brighter stars had colored fringes. | Preserve the shadows in the post curve, shift the darkest tones toward indigo, reduce lens separation and let the sky carry the colors from the two sides of the flock. |
| A lock and a two-line clear could look much the same if no particles happened to cross the rows. | Trace the event independently of particle density using the existing light fronts and their projected origins. |
| Wing tips merged into a block. The strongest rewards disappeared under the score panel or the well. | Curve the leading edge and separate the feather tips. Give the crown a second layer of moving light. Reserve space for both formations in the solo HUD. |
| The mock phone had much more headroom than a playing phone. | Fit the preview to a portrait well. In the game measure the queue and the score strip on layout changes. Fit and dim the compact figure above the queue and carry its light down both sides. |

### How the flight changes

The five moods now take about 66 seconds each at rest, with a 28% hold before the blend.
Levels still advance the mood. The palette spreads further across the flock, its axis rolls
slowly and the seven currents bank at different rates. The sky retains the shooting stars,
passing falcon and great turn. The two sides of the flock light the surrounding dust.

`rendering/swarm-trails.js` draws a cubic spine, a broad wash, fine fibers and moving tips
with one instanced strip draw. De Casteljau interpolation gives the tangent used to separate
the strands. The mesh is shared by the ambient currents and the event accents. The buffer
has a fixed capacity, uploads the live prefix and retires with the fluid renderer. No
particle history or extra full-screen pass is needed. Each strip uses 32 to 80 segments
according to quality. The existing particle counts, held sky and paced bloom remain in use.

| Cue | Visible response |
| --- | --- |
| Lock and hard drop | One curl in the piece color or two high, pale-tipped arcs. Repeated drops share the existing crowding limit. |
| One, two and three rows | A pair of strokes for each row, with staggered starts and increasing separation. A plain triple can still gather a figure. |
| Cascade and back-to-back | Later waves accelerate and pick up a second curling stroke. Gold light travels back along the original paths on a back-to-back. |
| Spin and twist clear | Two arms turn through the flock for a spin. Three arms wind around the clear beams on a twist. |
| Combo and level | A pair of moving tips climbs around the board. The chain heats up and grows its figure. A level pushes a broad wave of color across the flock, upward in portrait. |
| Four lines | Four bright rays give way to a bird with traveling wingbeats. An active chain keeps its growing figure. |
| Perfect clear, including a late award | The inward rush opens into twelve gold strokes and a shower of stars. Rose and gold threads trace either six branched petals or an eight-petal lotus. |
| End and restart | A falling fold settles the flock. A rising wave lifts it back into flight. |
| Meditation click | Five small curls open around the pointer. |

The solo well is deep indigo, with a cyan queue highlight and a quieter piece pulse.
Garbage blocks have a separate slate color. On landscape screens at least 720 pixels
high, the six readings sit below the stack during ordinary play. Shorter screens keep a
side panel, and portrait keeps the compact score strip. The style leaves the special
mode and danger colors in charge. The icon is a square camera capture masked to the
picker disc. The AVIF and Odyssey passage colors come from that master.

Reduced motion slows the strands and damps event light. Reduced flashing scales the
event curves, the light-front table, the banking highlight, the fuse, the level crest
and the sky pulses. Resetting a session clears the previous run's active and delayed
trails. Changing quality or losing the simulation retires the mesh and its resources.

### Reproducing the review

With the playground running, open
[the live demo](http://localhost:5173/playground.html?effect=murmuration&demo=1&board=1&maxFps=30).
The 44-second sequence includes a quad at 18.6 seconds, a perfect clear at 31.2 seconds
and a restart at 42 seconds. Use `t=12` without `demo` for the still above. For a held
event add `board=1&event=quad&eventAge=3` or
`board=1&event=perfect&eventAge=4.2`. The preview also accepts `cascade`, `crown` for
a late award and `click` as event names. Captures for this session are in the local
`artifacts/murmuration-review-2026-12-16/index.html`.

Checked fixed-time events in Chrome on WebGPU and WebGL2, including portrait and the
Minimal tier. Checked the running solo game at 1440 × 810 on both backends and at
1280 × 720 and 390 × 844 on WebGPU. The game shots use keyboard drops and a perfect
clear sent through the event bus. There were no shader or GPU validation errors.

| Chrome playground, High, 1920 × 1080, 30 fps cap | Motes | Median frame | 95th percentile frame | Median CPU time |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 60,000 | 33.3 ms | 34.1 ms | 1.1 ms |
| WebGL2 | 45,000 | 33.3 ms | 35.4 ms | 9.7 ms |

Each live sample covered 224 frame intervals on the same NVIDIA Blackwell machine.
The cap sets a 33.3 ms frame interval. The profiler's automatic missed-frame count
uses 16.7 ms and does not apply to this run. Physical phones, integrated graphics,
uncapped throughput, long sessions and multiplayer layouts remain unmeasured.
