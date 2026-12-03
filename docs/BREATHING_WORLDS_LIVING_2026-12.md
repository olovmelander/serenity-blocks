# Breathing worlds — the living pass (December 2026)

On 2 and 3 December 2026 all twelve breathing worlds were audited and taken further, on the stage of
the [masterpiece pass](BREATHING_WORLDS_MASTERPIECE_2026-10.md) and with the four
[moods](BREATHING_WORLDS_MOODS_2026-10.md) each already had. The owner asked that every world have
"its own distinct identity, mood and color", "breathe with the player" (brightening on the inhale,
"holding still on the hold", settling on the exhale), keep "slowly shifting and evolving throughout
a session", and stay "slow, smooth and soft, with no sudden flashes" ("especially" Electric Storm,
Solar Flare and Volcanic Fire). A guide (Sacred Geometry's square, Zen Garden's ring, Heart Glow's
orb) should be "beautiful, clear and easy to follow without effort".

The lead changed the stage first, audited the twelve and set numeric targets. Helper sessions then
took two worlds each through three rounds of audit, build and review (two on 2 December, the second
merged as it stood at the machine's shutdown; one on 3 December). Mood ids, world ids, the guide's
UI and the Sukha sessions are unchanged. Captures were reviewed at 1080p in the session and are not
kept in the repo.

## What the player gets

| World | Rhythm | What changed most | Airs (the first is the poster's) |
| --- | --- | --- | --- |
| Aurora Dreams | 5·2·7·2 | Snow ranges baked in Blender; a lake with water in it; its own stars | `emerald` `quiet-arc` `rose-crowns` `ice-haze` `violet-deep` |
| Sacred Geometry | 4·4·4·4 | The square fills the walked side; a river of light, rings of carved stones | `temple` `starlit` `incense` `amethyst` `ember` |
| Moonlit Waters | 4·7·8 | The whole night swells with the breath; a moon with a face; a still hold | `clear` `ice-veil` `broken-cloud` `deep-night` `sea-smoke` |
| Solar Flare | 3·1·3·1 | The star itself swells; surface relief, a soft limb, a slower corona | `noon` `ember` `rays` `pearl` |
| Heart Glow | 5·5 | A guide orb circles the lotus once a breath; rose and gold on deep wine | `still` `mist` `starlit` `breeze` `afterglow` |
| Crystal Prism | 4·4·4 | A rock chamber receding into haze; five solid crystals; a rest that glows | `clear` `mist` `low-sun` `after-rain` `moonbeam` |
| Volcanic Fire | 3·2 | A slow, heavy fountain of cooling clots; rivers on the far cone | `eruption` `clear-vault` `gold-fire` `crimson` `ash-veil` |
| Ocean Tide | 4·4 | Calmer water, a sun that moves with the air, sanderlings on a clean beach | `clear` `glass` `cloud` `breeze` `low-sun` |
| Zen Garden | 6·3·6·3 | A soft ring that shows direction and a hold's progress; a lit lantern | `clear` `bright` `veiled` `mist` `low` |
| Cosmic Nebula | 5·3·5·3 | Teal and deep-blue gas; eroded dust columns; stars of many kinds | `window` `rose` `deep` `gold` |
| Ancient Forest | 4·2·6·2 | Old wood, a living floor, ferns; about half its old GPU cost | `first-light` `high-sun` `gold` `rising-mist` `green-shade` |
| Electric Storm | 3·2·4·1 | Blue and indigo, filaments that settle in the hold; drapes and lamps | `still` `lamplight` `smoke` `lights-out` `blue-hour` |

Fixed on the way, as a player sees it: Volcanic Fire and Zen Garden, the least calm at the audit, are
inside the targets (the fountain no longer flickers like a torch); Moonlit's hard dark disc round the
moon, Sacred Geometry's sharp floor-light front and Solar Flare's dark limb outline are gone.

## The stage: holds and airs

**A hold is seen** (`stage/breath-world-host.js`). While the breath is held full (phase 1) or rests
empty (phase 3), the scene clock eases down to 28 % of its pace (at once under `seek()`), so what
runs on `u.time` or `u.breathInt` nearly stops; `u.hold` (0..1) serves a world that does more
(Aurora and Moonlit still their twinkle, Zen Garden's ring wells round). A world may set its own
`hold`, the share of pace given up (`HOLD_STILLNESS` 0.72 by default; 0.8 in Moonlit Waters and
Ancient Forest). Stillness and a hold do not add: `pace = 1 − max(calm × 0.7, hold × holdStillness)`.

**Airs turn a world over a session** (`stage/breath-airs.js`). An air is a state of the mood's light,
colour and weather, listed as objects with the same numeric fields; `createAirs(airs, { seconds })`
makes one uniform per field and each frame writes the blend of the two airs the clock is between: a
rest for 42 % of the period (`AIR_REST`), then a smoothstep melt; all worlds use 64 s
(`AIR_SECONDS`). The air clock (`u.air`, `frame.air`) is the practice's seconds, never slowed by a
hold or reduced motion. The first air is the mood as its poster shows it; the seed picks the
direction and how soon the first air turns (seed 0.5 goes forward from a full rest). Airs are offsets
and multipliers on the mood's constants, so one list serves four moods; a mood may override an air's
fields (`airs: { <air id>: { … } }`: Solar's Blue Star and Total Eclipse, Nebula's Crimson Deep,
Forest's `WARM_AIRS`; Aurora and Moonlit accept them) or scale the turn (`airTurn`: Heart Glow's
White Dawn 0.55, Ocean's Rose Dusk 0.5). `airs.now.<field>` holds the blend for CPU work;
`frame.tune(look)` lets an air turn the lens (exposure, bloom, grade, vignette, shafts and their
tint). The playground pins the air clock with `air=<seconds>` (`__BREATH_LAB__.setAir()`). At seed
0.5 air n rests from 64n to 64n + 26.9 s and is half melted at 64n + 45.4 s; the Hub posters' frame
(mood 0, seed 0.5, t 12) lies inside the first rest, so the airs do not change it.

## How the worlds were judged

**Calm.** `node scripts/breathing-lab/calm.mjs <vitePort> <world> [mood] [seconds] [extra query]`
runs a world live in the playground (1280 × 720, High, 30 fps cap, seed 0.5, the world's own rhythm;
`antialias=0` from round 3), waits 4 s, grabs a quarter-size frame about ten times a second for two
breaths (at least 16 s) and measures display luma on a 32 × 18 block grid:

| Number | What it is | Target |
| --- | --- | --- |
| `flash` | largest change of the frame's mean luma in 100 ms, % of white | under 1.0 |
| `localP99` | 99th percentile of a block's luma change in 100 ms (0..255) | under 8 |
| `flicker` | direction changes a second of the busiest blocks' brightness | under 1.0 |
| `breathSwing` | mean luma at the fullest frame minus the emptiest, % of white | 6 to 14 |

It also reports `localMax` (no target). A world that met the numbers at the audit must not get
worse. Traps: a run can open with the world catching up to a breath that jumped while the headless
page drew nothing (Zen Garden read flash 1.4–2.2 from that start, 0.4 steady), and a page stalled by
other GPU load packs several frames into one sample (flash 0.94–2.52 on calm worlds). Repeat a
surprising reading and keep the lowest.

**GPU cost.** `node scripts/breathing-lab/gpums.mjs <vitePort> <world> [mood] [quality]` reads the
p50 GPU ms from the playground's timestamp profiler in a 1920 × 1080 window at the stage's own size
(`stage=1&antialias=0`: High draws 1920 × 1080, Low 1264 × 711), 30 fps cap, about 12 s of live
breath, mood 0, on the dev machine's NVIDIA (Blackwell) GPU. The rule: at most +15 % over the base
code (the world modules before the pass), or up to 1.6 ms for a world cheaper than that; the same
at Low; Ancient Forest no heavier. Nothing in `update()` allocates. Only back-to-back runs in one
sitting, alternating base and new, count, comparing the lowest of N.
`scripts/breathing-gpu-bench.mjs` ([BREATHING_PERF_PASS_2026-10.md](BREATHING_PERF_PASS_2026-10.md))
runs uncapped and does not compare.

## The worlds

"The audit" is the lead's reading before the pass; later rounds win. Airs are in the table above,
numbers under [What it cost](#what-it-cost); modules are in `src/ui/effects/breathing/worlds/`.

### Aurora Dreams (`deep-relaxation`)

**At the audit:** the curtains lifted with the breath, but the mountains were a grey blotchy band,
the spruce cut-outs, the lake a flipped sky, and dark fill under each curtain's foot read as hills.

- **Ranges baked** (`aurora-ranges.js`, generated `aurora-ranges-data.js`): a Node heightfield
  rendered in Blender Cycles, packed into one 576 × 64 strip (`RANGES`, `aur_rangeFace`); the README
  in `scripts/blender/aurora_ranges/` remakes it byte for byte. A painted try read as crumpled paper.
- **Sky under a curtain's foot:** bloom 0.15, radius 0.08, threshold 1.0 (radius 0.7 hung a green
  halo under the hem); the veil fades long round the foot; rays fade at their lower end (`onset`).
- **Drapes** (a follow-up): each sheet hangs in drapes; where one turns away its hem lifts and its
  rays come in faintly above, so no hem runs on like a hill's crest.
- **Lake, spruce, stars:** swells bend the mirror (`LAKE_SHEEN`, `LAKE_SHEEN_QUIET` in the quiet
  moods); lit spruce with snow; its own stars (`aurora-sky.js`), still in a hold, coming out top
  down as the curtains sink on the out-breath.

### Sacred Geometry (`box-breathing`)

**At the audit:** a comet walked the square leaving nothing behind; the violet space was flat haze;
the floor's breath light ran out in a sharp front.

- **The square** (`pathLight`): the walked side fills behind the pearl, the next is faintly promised
  (`SIDE_PROMISED`), a finished side lets go over the next phase; states melt over `CORNER`.
- **Depth** (`voidAt`): a slow floor tide, a far river of light, lit billows and two rings of carved
  standing stones (`sacred-stones.js`: 8 near, 14 far), painted and mirrored, with no mesh.
- **Colour:** mood 0 gold on violet (was rose; the owner named "the violet space"); Pale Dawn's stones
  stand as dark silhouettes (a `stones` entry on the mood).
- **Cost:** stone maps and corner lights on the CPU (`stoneMap`, `pathLightAt`, `cornerLight`); the
  void only above the floor (`floorMask`); Low and Minimal drop the far ring.

### Moonlit Waters (`calm-sleep`)

**At the audit:** the least legible breath (only the halo and glitter width moved); a hard dark disc
round the moon, blob maria, smoky clouds, even stars. The ray-traced sea was kept.

- **The whole night breathes:** the moon's glow and the sky lift, the glitter path is drawn down the
  water on the in-breath; a still hold (`hold: 0.8`) stops the twinkle.
- **The moon** (`moonlit-sky.js`): maria where they lie, Tycho's rays, a halo soft on both edges
  (whole only in `ice-veil`), the crescent's glow on the lit limb. Lens shafts on it were removed.
- **Clouds:** far banks dark against the night, silver only near the moon (lit grey-white they read
  as daytime); Harvest Moon's umber with amber rims; Sea Fog's low swells.

### Solar Flare (`energizing`)

**At the audit:** a flat, cartoon-like disc that did not itself breathe; already calm. Round 1 only.

- **The star swells** 3.5 % (`SWELL`), light and heat rising; the dolly dropped to 0.035.
- **Surface relief** (`granuleCells`, `mesoNear`), fibril penumbrae, softer loops; the limb darkens
  only to 0.26 under a glow (`rimGlow`), removing a dark outline and the swelling edge's flicker.
- **Calmer motion:** an eruption lifts a prominence by addition, not multiplication; a slower corona,
  worked only outside the disc.

### Heart Glow (`coherence`)

**At the audit:** the orb beside the flower was an MSAA speck (see
[Things this pass paid for](#things-this-pass-paid-for)), never in the game; the clamp also clears
the moods record's WebGL2 glow at t = 7.0. The water and pads were flat, the colour violet.

- **A guide orb** (`lotus-guide.js`) circles the lotus once a breath on a ring on the water: its
  height is the lung fill (`acos(1 − 2 × breath)`), up the left, down the right; a soft pearl under
  the bloom threshold, the way ahead hinted by motes easing in over `REVEAL`.
- It follows the breath alone (so it moves under reduced motion), catches up at no more than
  `CATCH_UP` (2.4 rad/s) when the breath restarts under it, and stands taller in portrait.
- **Colour and water:** rose and gold on deep wine, green pads, fireflies mirrored
  (`lotus-lights.js`), the koi nearer and lit; the light follows the breath at no more than 0.6 lung
  fills a second (`breathLight`), so the petals no longer race.

### Crystal Prism (`triangle`)

**At the audit:** a strong hero crystal and fan in a vague cave; few floating crystals; a dark rest.

- **The rest glows** with the light the crystals drank (the airs' `after`); five solid floating
  crystals placed by screen (`SHARDS`), two near corners, druses on rock.
- **A chamber** (`crystal-cave.js`: `CHAMBER`, `chamberHit`) bending left into haze; rock plates as
  ledges (`rockFacets`), hanging points (`HANGING`); a quartz fringe that read as a barcode is gone;
  the fan's glow in the mist is a closed form (`prismHalo`).
- **Cost:** the chamber first cost +42 % at High and came back inside without changing a pixel (near
  rock masked first, band noise only in its band, the wall skipped under the floor, `floorCover`).

### Volcanic Fire (`volcanic-fire`)

**At the audit:** the least calm world: the fountain read as a torch flame and flickered; the sky
murky brown, the mountains dull.

- **Calm first:** closed-form flights, a narrower height range, every clock slowed.
- **The fountain** (`paintFountain`): clots white-yellow at the vent cooling to deep red, falling in
  a curtain, flights twice as long (`FLIGHT`); the column churns in lumps of fixed screen size
  (`LUMP_SIZE`) at a fifth of the rock's speed (`LUMP_SLIP`; at full speed they read as flame), and
  under 3 px they merge, so phones see a smooth jet. Each clot has its own shape (`clotField`).
- **Lake and night:** a warmed front runs out with the breath; a lit ash deck; a gullied cone with
  branching rivers (`RIVERS`, `FORKS`); the shore's fume varies (`shoreAir`).

### Ocean Tide (`ocean-breath`)

**At the audit:** the strongest picture, but bare sand, one diagonal shoreline, busy water and a
breath that barely moved the frame. `createSwash` is untouched.

- **Calmer water:** caustics, chop and foam at about half their pace; glitter thins on slack water.
- **The sun moves** with the airs (`keyLight`, never under `LOWEST_SUN`); the breath reads from the
  water's reach and sheen and a lens that opens from a lower base, so the picture is no brighter.
- **Sanderlings** in day moods; footprints and wrack removed (the owner wants a clean beach); the
  sand's shading runs only where sand is seen.
- **The water's edge** (round 3 and a follow-up): a crisp foam front, sheer fine lace (`foamLace`),
  a sky-mirroring film that drains down the slope in rills, a soft damp swash mark (`markFor`), a
  shoreline that reshapes only while the water climbs (`shoreClock`), lighter wet sand (0.53 of the
  dry albedo, was 0.36: a darker one widened the step at the moving front);
  `breath-ocean-edge.test.js`.

### Zen Garden (`zen-garden`)

**At the audit:** the ring read well but should be lovelier, its direction and progress clearer; the
back was dim and small, and the lantern did not light the sand.

- **The ring:** a soft glow with a fine thread, a trail on the side it came from, brighter sand
  inside (`RING_POOL`); in a hold light wells round until the arms meet; `RING_FIT` on narrow screens.
- **The garden breathes:** key light and lantern flame swell (the frame 0.90 to 1.05).
- **Lantern and back** (`zen-layout.js`, `zen-moods.js`): the lantern on a moss island lighting the
  sand (`LAMP_POOL`); a grove, two pines (`PINES`), a tiled wall; seven-lobed maple.

### Cosmic Nebula (`cosmic-breath`)

**At the audit:** the galaxy breathed well, but the nebula was a flat magenta wash in places, the
cliffs repeated and every star wore one cross flare.

- **The gas:** teal and deep blue, lit from the galaxy, rose and gold with the airs; the breath
  carries the light (`spreadOf`). Crimson Deep is crimson and teal in every air.
- **Stars** (`nebula-stars.js`, replacing the stage's field): four colours, spikes only on the
  brightest, a few near ones (`NEAR_STARS`), far galaxies.
- **Dust columns** (`nebula-pillars.js`, `COLUMNS`): two great, four short, with eroded heads,
  fingers, globules and a gold-to-rose rim, in front of the galaxy. Nothing moves with the breath.

### Ancient Forest (`forest-breath`)

**At the audit:** the weakest picture (smooth trunks, a smeared floor, blob leaves, odd yellow blobs
at the bottom centre) and the heaviest world. Round 1's work, all painted in the one backdrop.

- **Old wood** on the near rows (buttress, bark, moss, root creases); a floor with tufts, trunk
  shadows and light pools that widen with the breath.
- **Ferns, log, canopy** (`forest-flora.js`): `FERNS`, `LOG`, a canopy in depth order (`CANOPY`,
  `leafGrid`), shaft dust (`DUST`); `hold: 0.8`.
- **Cheaper:** the haze is two 2D noise fields (was a 3D fbm), each region bounded exactly.

### Electric Storm (`electric-storm`)

**At the audit:** a good globe and filaments in a nearly black room; a second violet world.

- **Colour:** blue and indigo, pink-white filaments; mood 0 keeps the id `violet-studio`, renamed
  Indigo Studio. The filaments' contacts settle through the hold (`settle`).
- **The room** (`storm-room.js`): drapes lit by the globe, so the wall breathes, parting on a
  moonlit night in mood 0 (`parting`); warm lamps at three depths; a table.

## What it cost

Calm, latest reading, as flash/localP99/flicker/breathSwing. "Audit" is mood 0 before the pass.

| World | Audit | Mood 0 | Mood 1 | Mood 2 | Mood 3 | Round |
| --- | --- | --- | --- | --- | --- | --- |
| Aurora Dreams | 0.54/5.1/0.33/13.5 | 0.36/4.4/≤0.27/8.5 | 0.43/4.4/≤0.27/8.7 | 0.25/3.7/≤0.27/6.4 | 0.31/2.5/≤0.27/7.4 | 3 (drapes) |
| Sacred Geometry | 0.49/8.8/0.38/9.1 | 0.47/6.6/0.30/9.6 | 0.50/6.6/0.31/9.7 | 0.56/6.2/0.34/9.0 | 0.44/5.3/0.24/9.2 | 3 |
| Moonlit Waters | 0.42/2.6/0.15/7.6 | 0.51/2.6/0.11/9.2 | 0.36/1.7/0.03/6.3 | 0.42/2.3/0.10/7.0 | 0.45/2.2/0.09/9.4 | 3 |
| Solar Flare | 0.71/4.0/0.31/10.4 | 0.83/4.0/0.24/10.7 | 0.45/2.3/0.17/6.8 | 0.46/4.0/0.22/7.4 | 0.55/5.1/0.20/7.7 | 3 |
| Heart Glow | 0.40/7.5/0.96/8.4 | 0.36/9.3/0.95/8.0 | – | – | – | 2 |
| Crystal Prism | 0.71/5.5/0.52/13.3 | 0.64/4.9/0.47/10.6 | 0.60/5.0/0.43/11.8 | 0.60/4.5/0.48/10.4 | 0.70/5.1/0.55/12.9 | 3 |
| Volcanic Fire | 1.19/13.8/2.47/6.8 | 0.75/7.2/0.58/8.4 | 0.77/6.8/0.54/7.5 | 0.65/6.9/0.59/6.8 | 0.83/6.9/0.49/8.3 | 3 |
| Ocean Tide | 0.31/10.9/1.24/2.6 | 0.30/8.5/0.58/4.6 | – | 0.33/10.0/0.68/– | 0.94–1.01/19.3–19.5/0.74/– | 3 (edge) |
| Zen Garden | 1.39/18.4/0.60/1.1 | 0.38–0.40/5.1–5.2/0.24/8.8 | 0.64/5.9/0.27/9.4 | – | 0.34/4.0/0.32/6.7 | 1 |
| Cosmic Nebula | 0.48/6.3/0.39/11.0 | 0.44/5.7/0.41/11.0 | 0.54/6.2/0.36/12.6 | 0.37/5.1/0.48/9.1 | 0.51/6.2/0.40/12.4 | 3 |
| Ancient Forest | 0.41/2.4/0.06/5.1 | 0.63/3.2/0.13/7.9 | 0.54/2.8/0.11/6.6 | 0.51/2.8/0.14/12.3 | 0.55/2.9/0.12/7.8 | 1 |
| Electric Storm | 0.70/6.5/0.17/5.3 | 0.61/5.7/0.18/7.2 | 0.55/5.7/0.18/6.4 (round 1) | 0.73/5.7/0.18/9.7 | 0.72/5.7/0.17/8.6 | 2 |

Accepted outside the targets: Heart Glow's localP99 (the guide costs about two points; up to about
9.5 accepted), Ocean Tide's swing (the tide's motion carries the breath) and its localP99 (the
wave's own run: 8.5–8.7 in its first mood, 10.0 in Rose Dusk) and Glowing Tide (the night bore, as before; its flash reads 0.94–1.01 from run to
run, on the code before the edge's follow-up too). Forest's and Moonlit's
mood 0 flash rose with their larger swing. Zen's audit reading was partly the start-up sweep (the
helper read a swing of 6.0 on the same code). Crystal's moods 1–3 predate its last vein change.
Volcanic's `crimson` air reads localP99 7.8.

GPU, p50 ms at the stage's drawing size, mood 0, each helper's last round:

| World | High: new / base | Low: new / base | How | Round |
| --- | --- | --- | --- | --- |
| Aurora Dreams | 1.124 / 1.470 (−24 %) | 0.348 / 0.425 (−18 %) | interleaved, lowest of 3 (a slow clock state) | 3 (drapes) |
| Sacred Geometry | 0.974 / 0.939 (+3.7 %) | 0.406 / 0.406 | interleaved, fastest of 5 | 3 (Low 2) |
| Moonlit Waters | 0.619 / 1.099 | 0.298 / 0.287 (+4 %) | back to back, lowest of 3 | 3 |
| Solar Flare | 0.916–0.933 / 0.833–0.844 (+9 to +12 %) | 0.383–0.403 / 0.377–0.393 | back to back | 1 |
| Heart Glow | 0.933–1.041 / 0.949–0.962 | 0.418–0.438 / 0.44 | back to back | 2 |
| Crystal Prism | 1.08 / 1.12 (−3 %) | 0.456–0.470 / 0.471–0.481 | back to back, lowest of 3 | 3 |
| Volcanic Fire | 0.812–0.813 / 0.746–0.757 (+8 %) | 0.352–0.358 / 0.325–0.329 (+9 %) | back to back | 3 |
| Ocean Tide | 1.18 / 1.13 (+4 %) | 0.462 / 0.418 (+10.5 %) | back to back, lowest of 3 (busy GPU) | 3 (edge) |
| Zen Garden | 1.36–1.43 / 1.764 | 0.658–0.677 / 0.804–0.814 | one session | 1 |
| Cosmic Nebula | 1.73 / 1.97 (busy machine) | +1.8 % | lowest against lowest | 3 |
| Ancient Forest | 1.21, 1.56 / 2.49, 2.39 | 0.51 / 1.04 | alternating | 1 |
| Electric Storm | 0.716–0.791 / 0.844–0.943 (round 1's commit) | 0.279 / 0.27–0.49 (round 1's commit) | back to back | 2 |

Other moods, where measured, are inside the rule: Solar −3 to +9 % at High, Nebula +0.7 to +8.5 %,
Forest 1.32–1.43 ms. Electric Storm has no A/B against the base.

**About the numbers.** GPU readings drift with the shared GPU's clock state, and only an A/B in one
sitting counts, so earlier rounds differ: Sacred Geometry read +19 % in round 2 and +3.7 % in round
3; Crystal Prism +8 %, +23 % and −3 % across its rounds; Moonlit's base never read under 1.10 in its
last sitting, while the lead's quiet baseline for it was 0.64. Compare a row's two figures, never two
rows. The lead's final one-sitting bench is the reference.

**The final bench** (3 December, `scripts/breathing-lab/bench-final.mjs`): every world in one
sitting, the base (origin/main at 0f789ca3d, served from its own worktree) and the pass alternated
base, new, new, base per world and tier, mood 0, 1920 × 1080, 30 fps cap, NVIDIA GPU; GPU ms p50,
lowest against lowest. Then the calm meter on the pass, mood 0, `antialias=0`.

| World | High: new / base | Low: new / base | Calm m0: flash / localP99 / flicker / swing |
| --- | --- | --- | --- |
| Aurora Dreams | 1.12 / 1.11 (+1 %) | 0.36 / 0.36 (−1 %) | 0.36 / 4.4 / 0.23 / 8.5 |
| Sacred Geometry | 1.59 / 1.46 (+9 %) | 0.43 / 0.41 (+5 %) | 0.53 / 6.5 / 0.30 / 9.6 |
| Moonlit Waters | 0.70 / 0.75 (−6 %) | 0.30 / 0.29 (+3 %) | 0.46 / 2.6 / 0.12 / 9.2 |
| Solar Flare | 1.26 / 1.07 (+18 %) | 0.38 / 0.35 (+9 %) | 0.69 / 3.9 / 0.25 / 10.7 |
| Heart Glow | 0.95 / 0.74 (+28 %) | 0.42 / 0.36 (+19 %) | 0.35 / 9.4 / 0.95 / 8.5 |
| Crystal Prism | 1.20 / 1.12 (+7 %) | 0.46 / 0.46 (0 %) | 0.63 / 4.9 / 0.45 / 10.7 |
| Volcanic Fire | 0.86 / 0.76 (+14 %) | 0.38 / 0.35 (+8 %) | 0.81 / 7.3 / 0.51 / 8.0 |
| Ocean Tide | 1.20 / 1.13 (+6 %) | 0.47 / 0.43 (+11 %) | 0.33 / 8.7 / 0.59 / 4.8 |
| Zen Garden | 1.32 / 1.59 (−17 %) | 0.60 / 0.83 (−28 %) | 0.37 / 4.9 / 0.24 / 8.8 |
| Cosmic Nebula | 1.61 / 1.50 (+7 %) | 0.66 / 0.60 (+11 %) | 0.43 / 5.7 / 0.40 / 11.0 |
| Ancient Forest | 1.12 / 1.94 (−42 %) | 0.46 / 0.90 (−49 %) | 0.64 / 3.3 / 0.12 / 8.4 |
| Electric Storm | 0.81 / 0.62 (+30 %) | 0.30 / 0.23 (+30 %) | 0.59 / 5.7 / 0.17 / 7.1 |

Every world keeps the rule: the four over +15 % (Solar Flare and Heart Glow at High, Heart Glow at
Low, Electric Storm at both) are under the 1.6 ms a world cheaper than that may spend. No world now
costs more than 1.61 ms at High; the dearest on main was Ancient Forest at 1.94. Heart Glow's base
read 0.74 here and 0.95 in its helper's sitting, where the pass read level with it: one more sign
that only a single sitting compares. Calm: every number is inside its target but the accepted
Heart Glow localP99 and Ocean Tide's localP99 and swing.

Other costs: Aurora Dreams' strip is the one new texture (576 × 64 RGBA8, about 144 KB on the GPU,
built from 53 KB of module text, disposed with the world). WGSL at High: Ancient Forest 95–97 KB
(66–68 before), Volcanic Fire 57–60 KB (56–59). Ancient Forest's compile is not slower
(`prepareWorld` + `compilePrepared`, mood 0, High, fresh Chrome profile, new against old, ms): WebGPU
warm 2902/1825/1217 against 2972/1893/1231, cold 986/1061/1256 against 2721/1508/1554; WebGL2 cold
3547/3652/3896 against 5311/3907/3421. No new dependency, render target, `ShaderMaterial` or GLSL.

## Things this pass paid for

Twenty-seven rows in the skill's gotchas, both copies: #502–504 (numerics), #602–603 (materials and
draw order), #909–910 (post and colour), #1003–1004 (textures, noise, targets), #1108–1109
(performance and tiers), #1211 (backends and capture), #1325–1328 (water), #1444–1447 (sky and
space), #1527–1528 (clouds and volumes), #1622–1624 (terrain), #1788–1789 (events and particles).
The lessons that reach past this pass:

- **A capped, shared GPU reads in clock states.** One variant can sit in the fast state every run
  while the other falls into the slow one two or three runs in five: alternate base and new in one
  sitting and compare the fastest state.
- **Bloom keeps a halo under a near-white edge.** r187's BloomNode weights its mips
  `mix(f, 1.2 − f, radius)` (the coarsest keeps about a quarter even at radius 0) and passes a whole
  pixel once its luma clears threshold + smoothWidth. Test with bloom 0 first.
- **An attribute extrapolated under MSAA** at an edge-on triangle went through `exp()` to a 10⁴
  speck that bloom made into Heart Glow's "orb". Clamp before any steep function.
- **A moving bright-dark-bright edge flickers** (a block reverses twice): keep the profile monotonic.
- **A linearly growing reach lights an area growing as its square**, raising flash: ease it out.
- **Patterns that read as something else:** cell relief on a wall reads as paving; veins from one
  broad noise as scratches; a regular fringe as a barcode; lumps at the medium's own speed as flame;
  clouds brighter than the sky behind as daytime; an unlit veil with a sharp foot as a dark hill.
- **An `asin` of a clamped share** is flat past the clamp: noise read through it makes level stripes.
- **Never edit a world file while it is being measured**: Vite reloads the page under it.

## Verification

A full set, per world, captured at 1920 × 1080 in the playground and looked at (not kept): every
mood empty and full; one breath in eight frames; every air at rest and half melted; portrait
390 × 844 at Low; Minimal; WebGL2 at Medium; `reduce=1`; `session=retention`; events at predicted
times; the console in every job. Later rounds re-checked what they touched.

| World | Last full set | Gaps |
| --- | --- | --- |
| Aurora Dreams | round 3; the drapes follow-up: every mood, the airs, portrait, Minimal, WebGL2, reduce, retention | seeds other than 0.5; the rose air in portrait |
| Sacred Geometry | round 2 (24 jobs); round 3: Pale Dawn, other moods match | the square's cross-fade after a jump |
| Moonlit Waters | round 3 (WebGL2 and portrait twice); mood 1's follow-up: WebGL2, Minimal, reduce, portrait, and moods 0, 2, 3 pixel-identical to before | – |
| Solar Flare | round 1; round 3: airs, CME, comet, Minimal, WebGL2, reduce, retention | none reported |
| Heart Glow | round 2 (with MSAA) | the airs' melts with the final guide; the way ahead easing in |
| Crystal Prism | round 3 (20 jobs); the vein change at 1080p and portrait Low | portrait plates |
| Volcanic Fire | round 3 (events in moods 0, 3; airs in moods 0, 2) | airs in moods 1 and 3 |
| Ocean Tide | round 3 (WebGL2 twice, MSAA); the edge's follow-up: WebGPU, WebGL2, Minimal, portrait Low, reduce | the gull's shadow at full size |
| Zen Garden | round 1 (portrait in four moods) | fallen leaves in portrait |
| Cosmic Nebula | round 3 (reported done) | – |
| Ancient Forest | round 1 | – |
| Electric Storm | round 2 (19 jobs); events in round 1 | – |

**Tests.** New in `tests/unit/`: `breath-airs` (rests, melts, never steps back, allocates nothing,
builds to WGSL and GLSL) and `breath-aurora`, `-crystal`, `-forest`, `-lotus-guide`, `-moonlit`,
`-nebula-airs`, `-ocean-airs`, `-ocean-edge`, `-sacred-stones`, `-solar-airs`, `-storm`, `-volcanic`;
`breath-worlds` gained the hold, the air clock under reduced motion and the frame a world is handed.
On the merged branch (3 December): the full unit suite passes (1589 files, 29 607 tests), and so do
typecheck, the TS and lint ratchets (lint at its baseline of 409), architecture fitness, boundaries,
the theme lifecycle audit, perf budgets, release gates, the production build (boot closure OK), IP
strings and the Pages artifact check.

```sh
npm run dev:playground
npx vitest run breath-          # on Windows: from a path with an upper-case C:
# a world at full lungs, the scene at second 12 in the light of second 150:
#   /playground.html?effect=breathing&world=deep-relaxation&mood=0&breath=1&t=12&air=150&maxFps=30
# a hold: &phase=1 (full) or &breath=0&phase=3 (empty) · first melt half-way &air=45 · air 2 &air=77
# &quality=Low (390 x 844) · &quality=Minimal · &forceWebGL=1&quality=Medium · &reduce=1
#   · &session=retention · &seed=0..1 · &pattern=<the world's rhythm> (default 5,2,7,2)
node scripts/breathing-lab/calm.mjs <vitePort> <world> [mood] [seconds] [extra query]
node scripts/breathing-lab/gpums.mjs <vitePort> <world> [mood] [quality]
node scripts/breathing-lab/posters.mjs <vitePort> <repoRoot>
```

Electron is blocked on the dev machine, so this pass's Hub posters are baked on the GPU with
`posters.mjs`: the frame of `scripts/capture-breathing.mjs --posters`, at 902 × 562; all twelve
were looked at. The folder's README covers the other tools.

**The real game** (`ingame.mjs`, 1440 × 900, WebGPU, High): booted `index.html`, entered Serenity
Mode through its card and opened the guide on each of the twelve worlds in turn, so eleven of them
came in through the world-change path. Each was live within 1.6 s, the stage reported the world the
guide asked for, and the console held only the headless autoplay and adapter warnings. Not
checked: integrated GPUs and phones; compile time but Ancient Forest's; seeds other than 0.5.

## Open

Owner calls:

- **Sacred Geometry:** a warmer rim on Pale Dawn's stones (`rim` in the mood's `stones`).
- **Volcanic Fire:** lumps climbing at a fifth of the rock's speed (calm over physics).
- **Heart Glow:** the guide's brightness against its localP99 of 9.3 (up to about 9.5 accepted).
- **Zen Garden:** a stronger moving thread on the ring (steady localP99 4.6 leaves room); a mesh
  lantern (the backdrop is ray traced with its own camera, so a mesh needs a new pipeline).
- **Ocean Tide:** a swing under 6 % carried by the tide's motion; airs gentle at thumbnail size
  (bolder is a change of numbers in `AIRS`); the damp swash mark darkens the sand by at most 8 %, kept
  subtle (one number in the sand's shading).
- **Aurora Dreams:** at mood 0, second 90, the hem of one drape reads as a ribbon about 800 px long;
  a dark pocket between drapes at x 1400–1650 (1920 wide).
- **Moonlit Waters:** Crescent & Milky Way now breathes 6.3 % (was 3.6 %): the crescent's glow
  could be wider still.

Still to do:

- **Aurora Dreams:** the bake's Cycles sample counts were not recorded; round 1's near-white
  portrait spot in the rose air, where two sheets overlap, was not looked for again.
- **Sacred Geometry:** the square's cross-fade after a jump (`light.fading`) not watched live; the
  Moonstone meteor missing from one predicted window; ideas: stones lit by the pearl, a turning river.
- **Solar Flare:** mood 0's flash read 0.64 to 0.84 on the same code in different sittings.
- **Heart Glow:** in Blue Moon the orb passes just under the moon; calm for moods 1–3.
- **Crystal Prism:** the vault's plates read a little like flagstones in portrait.
- **Ocean Tide:** sanderlings small (about 8 px at 1280 wide) and dark at dusk.
- **Zen Garden:** a plain moss band; Spring Dusk's calm.
- **Cosmic Nebula:** the GPU on a quiet machine; the left great head reads as a column; a lit ledge
  at the far left; knots off on Low; wisps a little like straight rays (round 2, not revisited).
- **Ancient Forest:** stylised ferns, a soft near canopy, roots as creases (meshes were dropped: the
  backdrop is one quad with no depth); the audit's yellow blobs are not in the final poster or the
  in-game frame (Autumn Gold), but no change was named as their cure.
- **Electric Storm:** an A/B against the base; Rain on the Window's violet window; low swing in moods
  0 and 1; the table only a strip in landscape.

Wanted from the stage:

- A shared star field (Aurora, Moonlit and Nebula each wrote one) and a shared helper to lay a mood's
  overrides over the airs (the same lines are in five worlds).
- A Minimal stand-in for the grade: there an air's saturation, shadows and highlights do nothing
  (Solar applies saturation in its own Minimal branch).
- `eventWindow` at seed 0.5 has Solar's coronal mass ejection and the Nebula's nova under way at
  t = 0, so a practice can open mid-event; and a way to see events (a playground parameter that
  forces one, or an exported f32 twin of `eventWindow`: five helpers wrote their own replica again).
- A seven-lobed `maple` mote shape (Zen Garden's falling leaves have five lobes, its others seven).
