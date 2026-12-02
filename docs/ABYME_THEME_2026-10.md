# Abyme — the board inside the board (2026-10-31)

A new theme, the 64th, unlocked by completing every orb of Odyssey chapter 7 (*Black Hole &
Abstract Transcendence*), as Thermal Bloom is chapter 1's reward and Painted Ages chapter 4's. Its
song is a placeholder (it has no entry in `AUTHORED_SONGS`, so it plays `blood-moon.mp3?song=abyme`)
until an authored track is supplied.

## The idea

The world is the player's own board, carved in black stone at every scale at once. A board is a
well of 10 × 20 cells walled on three sides and open at the top; a filled cell is a monolith.
**Every cell's face carries a whole board of its own, 1/24 the size** (a monolith's top, or an
empty cell's floor), and the board the camera sees is itself carved on a cell of a board 24 times
larger. It never ends in either direction (*mise en abyme*).

- **The dive.** The camera falls for ever into one cell, the *keystone* (column 3, row 2 of every
  board, always a monolith so the world round the camera never shifts): one scale every 150 s
  while nothing happens, a whole scale in 2.8 s on a four-line clear (the *plunge*, with the
  picture streaming toward the keystone). A game over climbs one scale back out.
- **Bigger is older.** Five scales are held at once (two above the camera's, two below). The
  smallest shows the board as it is; each larger one replays every change ~0.4 s later and 1.7×
  slower, so a lock lands, then lands again a beat later as a mountain, then again. The delays
  slide with the dive, so a scale that grows round the camera grows older with it, never younger.
- **Every top is a live mirror.** The boards carved on the faces glow faintly in the pieces'
  colours: wherever the eye rests, the board as it is now.
- **Gameplay.** A lock: the piece drops into place at every scale in turn, its foot glowing in its
  colour, and flares when it lands; the camera takes a knock when a landing reaches its scale or a
  larger one. A clear: the rows burn white-hot, sink into the face, and the rows above slide down
  over them. A combo winds the view into a spiral about the keystone (an Escher whirl: the ray is
  turned by an angle that grows with the log of its distance from the keystone in the image) and
  heats the seams. A four-line clear plunges a scale. A perfect clear floods every scale with
  light. A level is one mood on. A meditation tap sends a ring of light across the wells.
- **Moods** (by the clock in every mode, a level one step on, `abyme-moods.js`): seven since the
  2026-12 lighting pass (below). The sky over the wells shuts as the largest scale's stack climbs.

## How it is drawn

One material on a shell round the camera sphere-traces every pixel (`abyme-trace.js`); there is
no other geometry. The board states live in one small RGBA8 texture (10 × 100: a 10 × 20 board per
scale; code, same-piece side mask, an id byte) read with exact `textureLoad`s; the changes in
flight are a `uniformArray` of four rows per scale.

- **The field** walks the scales from the top slot down: at each, the well's walls, any falling
  piece, the cell under the point (a rounded box, inset where its neighbour is another piece, so
  each piece is one fused stone), then the board on that cell's face in its own coordinates. Every
  step also stops at the edge of the cell it is in, at every scale, so a monolith in the next cell
  is never stepped over (a DDA in all but name). Above a scale's relief the plane over it bounds
  everything. Bounds stop a step but never a ray (`pass` reaches a little through them; a ray that
  converged on a bound was the first bug of the build).
- **RELIEF_TOP** must bound every nested scale: `T = max(FRAME, BLOCK + T/SCALE)`, i.e.
  `max(FRAME, BLOCK·S/(S−1))`. With taller monoliths the first formula missed the boards carved on
  the monoliths and rays skipped the nearest board entirely.
- **Level of detail.** A scale is traced as stone while one of its cells is wider than
  `lodPixels`; below that the face shows the next board as a box-filtered engraving. The relief
  flattens smoothly toward that size (its height scaled by a smoothstep of its pixel size, normals
  corrected), so the switch is never seen (without it the switch drew bright arcs of constant
  distance across the faces).
- **Shading**: polished black stone (albedo ≈ 0.013, Schlick sky reflection, a sharp glint that
  draws a line of light along every rounded edge), soft shadows marched in the same field (the
  closest-miss estimate falls back to the plain one where the field jumps between scales), four
  occlusion samples, the pieces' colours glowing from the foot of every seam, fog measured in the
  dive's own scale (`zoom`) and clear for 30 units in front of the eye so the stack stays black.
- **Post** (`abyme-post.js`): hue-preserving bloom, an extended-Reinhard shoulder, calm boxes round
  the boards, the plunge's rush (16 jittered taps toward the keystone), the tap ring, an exposure
  lift for event flashes (never an added veil), grain and dither.

## Tiers and cost

`abyme-quality.js`: the march budget (64–170 steps), shadow samples (0–40), occlusion samples
(2–5), `lodPixels` (4.5–1.6), the post (none at Minimal), bloom and the rush. Dynamic resolution
(`abyme-resolution.js`, Black Hole's) holds the frame rate on weaker GPUs. Measured in the
playground at High, 2133 × 1153, RTX 5080 Laptop, `maxFps=30`: **GPU ≈ 5.8 ms a frame** (the
first build; the lighting pass below measured old and new side by side). The fragment shader is
~100 KB of WGSL since that pass (the field is emitted four times: march, hit, occlusion, shadow);
`tests/unit/abyme-shaders.test.js` holds it under 104 KB.

## Fast play

The owner asked that the theme hold up under fast play: many hard drops, clears and quick
combos. What was done and measured:

- **The echo hurries instead of skipping.** With changes arriving faster than a slow scale can
  play them, the change in flight finishes within `HURRY_SECONDS · √slowness` (its progress kept,
  never cut), what waits plays quicker after it, and past five waiting changes it lands at once.
  The busier the play (changes a second over the last three seconds), the less slow motion the
  giants use. Simulated in Node (a lock every `gap` s, clears on 45 %, quads on 8 %): before,
  46–90 % of each scale's changes were cut short at a lock every 0.22 s; after, none from 0.22 s
  up, and 14 % at the largest scale at an absurd 0.18 s (`tests/unit/abyme-world.test.js`,
  "fast play").
- **Quads in a row** chain into one steady fall (each plunge starts half way through the last);
  only the first rushes at full strength, so the picture never stays smeared.
- **Cost.** A falling piece is tested against its bounding box before its four stones (under fast
  play every scale has one in the air at every step of every ray), and the shadow march is
  skipped where the stone faces away from the light: the live stress (`?stress=0.2`, a drop
  every 0.2 s) went from 15.8 to 12.4 ms GPU (p50, High, 2133 × 1153, RTX). In the real game, 160
  hard drops in 20 s ran at a 5.5 ms median frame (p99 6.9 ms). Dynamic resolution covers
  weaker GPUs.
- **Ruins.** Fast players keep their stacks low, and an empty board is a flat field of wells:
  worn stumps of older games stand in the empty cells (fixed to their cells; they never slide
  with a clear), so the world keeps its relief at every scale however empty the board.

## The lighting pass (2026-12-02)

The owner, after playing the first build: audit everything and make it one of the game's most
stunning themes; keep what works (the terraces, the boards inside them, the glowing seams, the
chasm and its glow, the warm light and haze, the dark sky, the depth), make it change over time,
give every event an effect of its own, and make it hold up under fast play.

**What the audit found.** The picture was one hue per mood (the stone mirrored a tan or grey sky
and the fog laid the same colour over it), the seams' glow could hardly be seen (it lived at the
foot of side faces, in cracks the eye never looks into), the sky was a sliver with nothing in it,
the giant monoliths' sides were bare, the chasms showed their flat floors, the dive had no focus,
and five events (hard drop, twist, back-to-back, cascade, level) only made the flash a little
stronger. A landing's flare was one slot a scale, so each new landing cut the last one's light.

**What changed in the picture** (`abyme-trace.js`):

- **Black stone, two-colour light.** The stone is dark again (albedo ≈ 0.01) and every mood is
  two colours: the light, and the `abyss` glow of the mist in the chasms, near its complement
  (moonlight over an ember glow, amber over teal, violet over green). The hemisphere under a face
  is the abyss colour, and walls glow in it the deeper they stand in the mist.
- **The edge of light.** Every piece is outlined on its top in its own colour, where the top
  meets its rounded edge: a line a few pixels wide at any distance (never wider than six pixels,
  so a giant's outline is a hairline too; giving up strength as it widens, so far boards glow
  softly where near ones are drawn). A stone runs on into its own piece's next cell past the
  line's width (`FUSE`), so a piece is one outlined shape with no line across its joints; the four
  stones of a falling piece overlap there, and the nearest is the one whose cell the point is over.
- **Boards on the sides.** A monolith's side carries the next board standing, as an engraving
  (one `emitEngraving` call serves tops and sides): the walls of every chasm are lit like a city.
- **The mist.** An exponential atmosphere integrated along the ray in closed form, measured in
  the dive's own scale: it thickens downward for ever, so no chasm shows its floor. Far chasms
  fade into the horizon's haze instead of meeting the sky as a sea.
- **The beacon.** A cone of light out of the keystone's depths (analytic: the ray's closest pass
  to the dive axis), the same at every scale, with rings climbing it in log-height; it is mirrored
  in the polished tops. It is the picture's focus and the eye of the combo's spiral.
- **The sky.** A dark zenith falling to a horizon band, the light's halo, the abyss colour
  answering from the far side, and stars: one to a cell of a grid round the sky, a pixel or two
  wide at any frame size, turning slowly (mirrored in the stone too).
- **Seven moods** (was five): moonstone, amber vigil, ember dusk, black sun (a night: almost no
  key light, the seams and the stars carry it), verdigris, rose quartz, ultraviolet.

**What turns by itself** (`abyme-world.js`): the moods (115 s each), the dive (150 s a scale),
the **orbit** (the camera circles the keystone once in 560 s, so the same light is met from
behind, from the side and head on), the **crane** (210 s: low, skimming the tops under half a
frame of sky; high, looking down into the wells), the light's own sway and height, the sky's
turn, and the **tide** (every 19 s a soft wave of light runs out through the seams; every third
one runs back in). None of it under reduced motion except the moods and the tide.

**Every event its own** (all on the shared surge, `gameplay-surge.js`: fast play builds a
brighter world, never a strobe):

| Event | What it does |
|---|---|
| lock | the piece drops at every scale in turn (dark stone, edges and foot alight); where it lands it flares and a ring of light runs out over the board, across every board carved under it |
| hard drop | it falls from higher, the ring is stronger, the camera takes the knock |
| clear | the rows burn white-hot, sink and close; the same rows burn in every engraving that carries them |
| cascade | each wave past the first sends an aftershock out through the scales |
| twist | the light itself swings once round the wells: every shadow turns a full circle |
| back-to-back | the seams and engravings are gilded, and stay gold while the run holds (a Swell, 9 s) |
| quad | the plunge; the rush is now a prism (near taps weigh on blue, far on red); its call runs out through every scale |
| combo | the spiral winds; the beacon's rings quicken; the seams burn hotter |
| perfect clear | every scale floods with light (eased in over 0.14 s), three white waves, the beacon's crown, a wider bloom |
| level | the dawn: a front of light crosses the wells from under the light, and the mood moves one on |
| game over | the camera climbs a scale out and the seams die down to embers until the next piece |
| tap (meditation) | the ring, a soft wave from the keystone, and the beacon answers |

**Fast play.** The landings are four rows a scale (`LANDING_ROWS`), each fading to nothing by the
end of its life, so the light of the landings never falls by more than a fifth of one flare in a
frame at a hard drop every 0.22 s (one slot cut 0.6). Waves are a fixed pool of six: a new one
takes a slot only from a wave that is all but spent, else it is let go, so none is ever cut while
bright. A run of plunges tires the rush (to a third), the bloom and the mist take only a little
of the heat, and the perfect clear's flood and the tap's ring ease in. A stone never falls
through the eye (`clearOfEye`: where the eye stands over a locking piece's cell at some scale, the
stone starts its fall from under it; before, a lock on the cell under the camera at the next scale
up filled the frame with the inside of a giant for a few frames).
`tests/unit/abyme-living.test.js` holds all of this with a scripted session (a hard drop every
0.2 s with every event on top): finite numbers in every uniform, bounded pools, no cliff in the
flash, the beacon or the seams between two frames.

**Measured.** Same view, High, 1600 × 900, RTX 5080 Laptop, `maxFps=30`, old and new interleaved
on two private servers: 6.2 / 6.5 ms and 5.4 / 6.4 ms GPU (p50): about 12 % dearer. In the real
game (headless Chrome, WebGPU, High, 30 fps cap): 40 s of ~8 events a second fed to the theme's
director on top of a live run: no console error, no dropped event, dynamic resolution at 1.0
(7.2 ms average), heap 54.5 → 56.6 MB after a collection. The fragment is ~100 KB of WGSL (the
ceiling in `abyme-shaders.test.js` is 104).

**Traps met.**
- A wave pool's unborn slots had an age of `time − (−Infinity)`: an infinite place over an
  infinite width is a NaN on every stone (every surface black, the sky fine). Write a spent slot
  as plain numbers. (The same fault as the tap's ring in the first build.)
- A line drawn at a box's edge by distance covers the whole rounded bevel, whatever its width: on
  a giant that is a band 16 px wide. Centre the line on where the top meets the bevel instead.
- Edits to several files from one shell script while Vite serves the page are fine, but a long
  capture in the same tab then times out on navigation: wait for `__PLAYGROUND_READY__`, not the
  navigation.
- A harness that hard-drops at random tops the board out in seconds and then presses Space on the
  game-over panel: feed the theme's director for the long stress and keep real keys calm.

**Not done / open.** The theme song is still the placeholder. The icon was re-baked from the new
look (`icon=1`). Light shafts were left out (nothing of a larger scale stands above the eye to
cast them). The orbit and the crane are new motion behind the board: if either distracts in play,
`ORBIT_SECONDS` and `CRANE_SECONDS` are the two numbers.

## Files

`src/themes/abyme/`: `abyme-core.js` (three-free: geometry, the board model rebuilt from
PIECE_LOCK/LINE_CLEAR, the echo, the dive), `abyme-trace.js` (the material), `abyme-world.js`,
`abyme-post.js`, `abyme-moods.js`, `abyme-quality.js`, the adapter `abyme-theme.js`, the director
`abyme-director.js`, layout reads, resolution, the piece palette. Playground:
`src/playground/effects/abyme.effect.js` (`?effect=abyme`; parameters in its header: `event=`,
`eventAge=`, `phase=`, `whirl=`, `board=1`, `debug=1..4`, `icon=1`, …).

## Limits

- The game never tells a theme its board, so the board is rebuilt from the lock and clear events
  (`abyme-director.js`): garbage rows are not seen, and the keystone is always shown filled.
  A run whose board the model cannot follow (Infinity's tower, an Odyssey orb taller than 24 rows)
  is light-only until the next run: its clears light and plunge, its locks place nothing. In
  local multiplayer the first player to lock owns the carved board; the others' clears are
  light-only. Stillfall puzzles and orbs that start with filled rows begin with cells the model
  never saw, so early pieces can stand on air.
- A new run empties the board (the emptiness rolls outward); meditation raises the old, finished
  stack back out of the stone (`restoreAncient`), since it has no board of its own.
- Each larger scale skips ahead when changes arrive faster than it can play them (it lands the one
  in flight at once and plays the next).

## Icon

`?effect=abyme&icon=1&quality=Ultra&t=4&hud=0` (moonstone, the spiral wound, the camera looking
down into the keystone), the middle square cropped at (0.43, 0.52) × 0.92 of the frame height,
baked to a 512 px disc with gamma 0.92, contrast 1.12, saturation 1.18, brightness 1.06.
