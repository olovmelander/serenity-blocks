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
- **Moods** (by the clock in every mode, a level one step on, `abyme-moods.js`): moonstone,
  amber vigil, ember dusk, verdigris, ultraviolet. The sky over the wells shuts as the largest
  scale's stack climbs.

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
playground at High, 2133 × 1153, RTX 5080 Laptop, `maxFps=30`: **GPU ≈ 5.8 ms a frame**. The
fragment shader is ~83 KB of WGSL (the field is emitted four times: march, hit, occlusion,
shadow); `tests/unit/abyme-shaders.test.js` holds it under 88 KB.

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

## Files

`src/themes/abyme/`: `abyme-core.js` (three-free: geometry, the board model rebuilt from
PIECE_LOCK/LINE_CLEAR, the echo, the dive), `abyme-trace.js` (the material), `abyme-world.js`,
`abyme-post.js`, `abyme-moods.js`, `abyme-quality.js`, the adapter `abyme-theme.js`, the director
`abyme-director.js`, layout reads, resolution, the piece palette. Playground:
`src/playground/effects/abyme.effect.js` (`?effect=abyme`; parameters in its header: `event=`,
`eventAge=`, `phase=`, `twist=`, `board=1`, `debug=1..4`, `icon=1`, …).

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
