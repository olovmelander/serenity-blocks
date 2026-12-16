# Rainbark — the painted giants come alive

The second pass on Rainbark (2026-10-13), on WebGPURenderer + TSL with the WebGL2 backend as
fallback. The first pass (branch `ccr-b2364ce7-64kjge`, merged as `589ee199`) built the grove:
the painted bark, the composition solver, the air, the mist floor, the canopy and the Climb, and
left every gameplay beat undrawn ([`RAINBARK_HANDOVER_2026-10.md`](RAINBARK_HANDOVER_2026-10.md)).
This pass draws every beat, adds the grove's ambient life and the light that turns with the
clock, and reworks the environment against two rounds of an independent art critic. The spec is
[`theme-concepts/rainbark.md`](theme-concepts/rainbark.md); where this file and the code depart
from it, they win.

## The picture

The middle storey of a forest of colossal rainbow eucalyptus, in blue air over a floor of
luminous mist. On the left the **Elder**, a wall of painted bark: tall torn ribbons of lime,
emerald, teal, cobalt, violet, ruby and ember in a cool slate matrix, each ribbon streaked along
the grain and drifting in colour along its length, its torn edges lifted into light lips over a
soft contact shadow. Sunlight comes through the canopy as **dappled flecks**: each fleck a few
soft, jittered ellipses that merge into pools, stretched along the sun's ray, as bright on the
whole as a solid fleck, its rim on the near bark a soft ramp over many pixels; inside, a finer
dapple of the leaves' pinholes laid on the bark itself, two layers (a few large pinholes and many
small) whose number swells and thins with a slow noise so they gather into pools (after the
fleck's shoulder, so a fleck's heart is never one flat plateau; on the flecks' own light only, so
the bare slate's glow stays even): never stuck-on discs, pasted pills, slats or a printed grid of
dots. On the right two slim **Sisters** set deep, a two-strand **liana** slung between them.
Behind the card the grove recedes in blue haze toward **gold air** on the sun's side, never a
colonnade: its trunks in clumps of two and three with open gaps between (the gold air opens
behind the card's right half), of every girth (the near ranks from slim poles to giants), the
near ranks leaning a degree or so to one side or the other (no two crossing in the frame), each
trunk its own tone and its own depth in the haze, some standing clear, some faint; above, the canopy in two
storeys of leaf clusters glowing green with the sun through them, the air under them lit
green-gold, their edges ragged with leaves at any distance and lime toward the sun, the lower
storey hanging below the canopy's edge into the haze, every trunk ending in its leaves; below,
the mist floor with its pools of sun.

What moves by itself: the bark ripens (patch lifetimes 4–10 min, a visible wrap every few
seconds), strips of bark shed and fall as **quills** that drift out into the air (1–3 a second in
menus, fewer in play), sunflecks crawl with the canopy's wind, the mist tide breathes (150 s),
shafts of light follow it, the liana sways, and now and then a small flock of **rainbow lorikeets**
crosses the air (Medium and up).

**The light turns with the clock** (`LIGHT_WHEEL`), whatever the level: a wheel of four moods over
each storey's own colours — morning (as authored), noon (whiter, cooler shade), gold (an amber
sun, rose-gold air, its sun's hue turned without dimming the key light), pearl (a soft lilac
light) — 100 s a mood, held only 15 % at either end, so the light is on its way most of the time. The level adds the Climb on top: a new storey, a new
zone. (Six moods since the living pass, 2026-11-18: ember and dusk stand between gold and pearl.)

## Event language

Every beat is a material event on bark already in the picture, or a change in the grove's light
and air. Nothing leaves the card as light; nothing crosses it.

| Event | What happens |
|---|---|
| lock — **the Peel** | On the lane trunk by the piece's columns (0–4 the Elder's card-facing side, 5–9 Sister One's sunlit side), at the piece's rows: a gold hairline splits, a tall torn ribbon unzips down the bark, its freed end lifting off as an open lip, and under it the bark is bared fresh: First Skin lime that ripens into the piece's own colour in under two seconds, wet, with a darker margin at its torn edge. Each ribbon has its own outline (its two sides meander on their own, the whole ribbon sways; the cambium's cream shows only in breaks along the tear). The strip lets go, pops out into the air and, as it dries, rolls across its width into an open curl (most of a turn, never closing on itself), the lane's rust-maroon bark outside, the cream underside within, tumbling away. Bared bright, every band settles to 60 % of its chroma over three seconds: it belongs to the tree, never a paint chip beside the card. The lane itself stands in old bark (rust, maroon, slate), so the last half-dozen pieces stand out on it as a staggered column of ribbons (never a ruled stack; on Sister One's slim lane narrower bands, staggered across the whole lane, two at most) and erode back into the bark within about 40 s. |
| hard drop — **the Knock** | The strip tears off whole; a gleam in the bark's own colour runs up the struck side of the trunk as a chevron, the bark it passes half again as bright (crisp at its front, a soft tail behind, lagging toward its sides: never a ring round the bole); flakes shake loose from above the impact. No camera motion. |
| clear ×1–3 — **the Shed** | Lowest row first, 120 ms apart: a gold split runs round both near trunks at each cleared row, the girdle's bark peels down in lips of old bark (violet to ember, from the middle of the visible arc, staggered and of mixed sizes, two at most on Sister One) that curl over as they lift, pop clear and fall away, the ring blazes First Skin, then ripens cell by cell, left to right, into the cleared row's own ten colours. Every ring is torn, never cut: its own height (±30 %), each edge meandering on its own, its cells parting along ragged, slanted lines (never a barcode). A double also girdles the R1 trunks; a triple shakes a curtain of quills off the grove. Every shed thing fades where it nears the card, judged along its whole length. |
| four lines — **the Great Moult** | A creak (every old lip lifts), then a ragged front sweeps down every trunk in view: above it every coloured patch is bared in wet First Skin (three limes; the slate matrix stays), the iris closing a quarter stop so it never clips; quills pour off the grove along the front; from the foot of the frame the colour climbs back in crisp tongues, rank by rank. The near grove stays younger for minutes. |
| combo — **Opening the canopy** + **Quickening** | Each link opens a gap in the crowns over a fixed station on the lanes: a pool of sun lands there (the gap's pinhole image: a solid disc of light, faintly dappled at its heart, never a dim blob) under a slanted golden beam of lit haze that reads whatever its angle to the sun (and never crosses the card), a puff of leaves falls; count the pools. The bark's clocks run faster with the chain: the grove visibly ripens, colour flowing up the trunks; from ×4 the flecks crawl in a stronger wind. |
| combo break — **the Set** | The gaps close in reverse, the quickened bark sets (its sheen dips), and a curtain of quills (8 per link of the chain) falls off both near trunks. |
| T-spin — **the Unwinding** | A helical strip unwinds round the trunk on the T's side like an apple peel, one turn per line (count the diagonal stripes), ripening from First Skin to the T's emerald; the freed strip lifts off as a lock's does and curls as it falls. The scars last the level. |
| back-to-back — **the Sunshower** | Rain glints where the light catches it (backlit toward the sun, bright in the flecks, faint in shade; short streaks, never longer than 70 px on screen, the nearest dimmed), heavier per back-to-back; the grove goes wet — darker, glossier, deeper in colour — water running down the near bark in broken, beaded rivulets that mirror the bright air and glint in the flecks — and dries slowly when the run breaks. |
| perfect clear — **the Floor** | The mist drains far below the walkway and the haze thins: for the first time the forest floor shows, warm gravel, a braided stream in soft wet banks mirroring the gold air and glinting in the flecks, the session's shed bark as a carpet, the trunks' buttresses standing on it; the frame lifts a fifth of a stop. Mist and haze return over the next fifteen seconds. (Seen from this far up, the flecks are never read finer than a pixel: no speckle.) |
| level — **the Climb** | 1.2 s after the clear, the walkway rises a storey (12 m) over 3.5 s into the next zone's light. |
| game over — **Mistfall** | The mist rises past the camera: a quiet blue-lilac fog; the next run brings the morning back. |
| meditation | A click peels a band at the lane point nearest it, each click the next age of the bark; click chains open gaps. |

## How it is built

`src/themes/rainbark/` (new this pass: `rainbark-events.js`, `rainbark-curls.js`,
`rainbark-life.js`):

| Module | Role |
|---|---|
| `rainbark-events.js` | The event table's writer (renderer-free): peels, knocks, girdles, helices, the moult and the gaps, each block compacted to its front every frame with its count, slots recycled in place (nothing allocated after construction). |
| `rainbark-world.js` | Turns the director's sink calls into the beats: where a lock peels (`peelTarget`: the lane, the column across it, the rows cast onto the trunk through the rest lens), the Shed's rings (`shed`, `visibleArc`), the Moult, the gap stations (`solveStations`, every frame from the live layout), Quickening (integrated group-clock rates), the Set's curtain, the Unwinding, the Sunshower's rain and wetness, the Floor's drain, meditation's clicks; the light wheel over the palette; the curls' emitters. |
| `rainbark-tsl.js` | `rbBarkEvents` (the near trunks' overlay: one named Loop per block over its live rows), `rbLaneOld`, `rbMoult` (every trunk, near and far), `rbBandAlbedo`, `rbSpots` (the flecks' clusters, a laid-out pure helper), the canopy's lower storey (`CANOPY_UNDER`), the bark's streaks and lips. |
| `rainbark-curls.js` | One instanced draw of strips (14 × 10 segments) for every shed thing: ambient quills (respawned per slot and cycle, closed form in the clock), a lock's strip (an open lip riding the unzip front, then drying into a spiral quill), the Shed's plates, the Moult's and the Set's quills, flakes, leaves, the T-spin's corkscrew. Rolled, tumbled, eased and fluttered in the vertex stage; rolled round a centre behind the old bark, so the old bark is outside and the pale underside inside, as a strip curls on the tree; backlit where the sun is behind; kept clear of the card vertex by vertex. Unlike the other fx it writes depth (an alpha-tested strip hides its own inner turns). |
| `rainbark-fx.js` | The shafts (ambient, god-rays in the Fog Line; one per open gap), the Sunshower's drops and (third pass) the motes adrift in the air. |
| `rainbark-life.js` | The liana (two twisted strands) and the lorikeets. |
| `rainbark-sky.js` | The backdrop, now with the Floor's branch. |

## Verification

**The critic.** An independent art critic (an agent that never saw the code) scored ten rounds of
the same 24 framings (rest, the board, every event at one or two moments, four storeys, a phone,
Low and Minimal on the WebGL2 backend, the bark close-up, the gold mood, Mistfall) plus a dried
strip and a Sister One lock, against the house bar (Solar Eclipse, Painted Ages, Himalayan Peak,
Starlight, Lunara):

| Round | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Environment | 5 | 5.5 | 6 | 6 | 6 | 6 | 6.5 | 7 | 7.5 | 7.5 |
| Effects | 4 | 5 | 5.5 | 6 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 7 |

Its round-10 verdict: nothing blocks a masterpiece verdict; at the house bar, at its lower end; no
flash concern; nothing touches the card. What it would do next, ranked: a flake still shows
face-on now and then (a violet disc by Sister One; the curtain's quills have since taken the
bands' 60 % chroma, which tamed their magenta); the L12 right-hand limbs still read as straight poles; the
trunks are untapered cylinders (and the gold window behind the HUD could be wider); the Knock is
a soft dome rather than a band riding the trunk's curve; the Shed's lips are all horizontal; the
dapple spots share one aspect; the canopy's lower layer could be greener; the floor's channels,
wet bark's visibility, the flat grey L8 and the slate tint. Its structural ceiling: plain
cylindrical trunks and a canopy built as a textured plane.

**Measured as we went** (1440 × 769 playground, RTX 3070, WebGPU): the Elder's mean luminance at
rest 93–96 (the flecks never dim the hero trunk; inside a fleck 185–235 in pools and gaps, its
rim a ramp over 8–20 px); the canopy strip at rest rgb(98–104, 113–121, 110–117) (green, never
grey-teal); the gold mood's Elder ~71 (its exposure left at 1.0: raised, it clipped 85 % of the
gold air); WGSL and GLSL built for every material at Minimal and Ultra on the CPU
(`rainbark-shaders.test.js`: no NaN, no MaterialX noise, no equal-edge smoothstep, within the
uniform and vertex-buffer limits). Every capture's console held only the dev server's HMR socket
and Electron's dev CSP notice: no WebGPU validation error.

**Gates** (on the branch, before any commit): typecheck clean; lint ratchet 612 errors (main's, under
the 807 baseline; 0 errors in `src/themes/rainbark/` and its tests); TS ratchet at baseline;
architecture fitness OK; theme lifecycle audit passed; palette gate 0 matches (one warning, already
on main); boundaries clean; the 12 Rainbark test files (308 tests) pass; the full unit suite passes
but for `tts-recorder-e2e` and `odyssey-level-briefing`, which fail on main as well; `npm run build`
with the boot closure OK; IP strings OK (including `dist`); pages artifact OK; release gates and
perf budgets pass.

**The real game** (`?skipIntro=1&themeValidation=1&unlockAll=1`, Rainbark pinned, scripted locks,
hard drops, clears, a chain, four lines, a level-up; 1584 × 813, RTX 3070): on WebGPU at High,
85–130 fps (display-capped at 130; lower while other sessions loaded the GPU), no dropped events,
every beat counted (locks, hard drops, clears, a chain, four lines, a level-up, game over and the
next run's morning), a live switch to Medium rebuilt in 4.8 s, and leaving the theme left 0
canvases; the console held only Chrome's power-preference notice and the theme's own "Scene
ready". On the WebGL2 backend at Low, the same run at 130 fps with every beat counted, the live
switch to Medium rebuilt in 15.7 s (its shaders compiled cold), leaving left 0 canvases, and the
console was clean. The phone validator (`npm run validate:mobile:webgl2 -- --theme rainbark`,
390 × 844 at DPR 3, software WebGL2) passed at Low and at Minimal with no failure.

**The WebGL2 backend's first build is slow (open).** On WebGL2, ANGLE compiles each program on
the main thread, and this pass's shaders are bigger: the near bark carries the board's marks
(`rbBarkEvents`, loops over the event table), and that overlay alone more than doubles its compile.
Measured cold (shader cache defeated), 1440 × 769, RTX 3070, total main-thread blocking until
ready: at Low, main 13.0 s against 25.2 s here; at Medium, main 12.6 s against 23.7 s here. Warm
(Chrome's program cache, every later visit) it is a few seconds. WebGPU is unaffected (ready in
about 2.5 s). Two fixes are in: the trunk's dissolving top no longer inlines the canopy's lower
storey and its second pass of air (the near bark's shader 155 → 134 KB at Medium), and the fleck
spots no longer call another laid-out helper (which made a material's second build emit its
functions in another order, a whole second compile of the near bark: 9–13 s). What would cut the
rest: drawing the board's marks as their own small overlay draw over the near trunks, or warming
the WebGL2 programs off the first frame.

**Captures** in [`rainbark-captures/`](rainbark-captures/): `overhaul-environment.jpg` (rest, L1,
L8, L10, L12, the gold mood), `overhaul-events.jpg` (a lock at 0.3 s and 1.4 s, a hard drop, a
triple at 0.75 s and 1.8 s, four lines at 1.3 s and 4.2 s, a 6-chain, the Set, a T-spin,
back-to-back, the Floor), `overhaul-tiers.jpg` (the board, Low and Minimal on WebGL2, Mistfall).
The `*.webp` files there are the first pass's.

**The icon** (both `src/themes/rainbark/rainbark-theme-icon.png` and
`public/assets/themes/rainbark-theme-icon.png`): the bark close-up (`icon=1`, yaw 24°, pitch 8°,
fov 30°, an I piece's peel 0.45 s in), cropped by the critic's reframe (the lime strip and its
curl right of centre against the blue air, ~1.3× in), a 512 px full-bleed circle, judged at 80 px. Superseded 2026-10-23 by a painted trunk beside the grove ([THEME_ICON_AUDIT_2026-10-23.md](THEME_ICON_AUDIT_2026-10-23.md)).

## Third pass (2026-10-21): light in the air

A short pass on the round-10 critic's open list and a fresh look at the rest frames, keeping the
spec's light design (pinhole flecks, blue aerial perspective, the glowing mist: never god rays).
Before/after: [`rainbark-captures/third-pass.jpg`](rainbark-captures/third-pass.jpg).

| What | Change | Where |
|---|---|---|
| **Motes** (new) | Seeds, pollen and spores adrift in the air in front of the eye: one instanced draw (80 on Minimal … 560 on Extreme), closed form in the clock, world-fixed and wrapped round the eye (parallax with the breath; a Climb streams them down past it). Each glints only where the canopy's light reaches it (`rbFleck` at its place, the very light that lands as flecks on the bark), more toward the sun, in brief flashes as it tumbles; in the shade only a trace of the sky's light (lit by the bright air, every mote showed at once, a snowfall); veiled in the pearly zones; out of the card's band. | `MOTES` (core), `createMotes` (fx), `QUALITY[*].motes` |
| **The far grove** | Each far trunk lit on one side: the sunlit haze wraps its sun-side edge (`GROVE_RIM`), its shade side keeps 8 % of the satin sheen (two bright hairlines, one down either edge, read as glass pipes) and its ambient falls toward the shade. | `GROVE_RIM`, `rbBark` (far draw) |
| **The canopy** | The leaf masses' tone spread halved (`tone` 0.38 → 0.2: the patchwork read as camouflage), clusters a few metres across shaded inside each mass from the fBm's fine bands (`clusters`), the backlit rims lime toward the sun only (`rimBase` 0.4 → 0.25), a slightly wider halo round the openings. A wide halo (30 % over 4.5 px) was tried and rejected: the masses turned to dark islands on a pale ceiling. | `CANOPY`, `rbCanopy` |
| **The mist** | The billows' slope saturates later (`slopeRange` 0.16 → 0.26: most of each lee was one flat blue fill, a puddle), and with two octaves a third, 2.6× finer, shades their surface (`third`, `relief`: light only, never the blue), so the lees break up and a lit front reads as cloud. | `MIST_BILLOWS`, `rbMistField` |
| **The Shed's lips** | A ring's sheet pieces were short, wide strips rolled into tight tubes (a level row of pills along the ring): the lip opens to 1.4 rad (was 2.1), stays a lip once free (only 30 % eased into the plate), and each slants by its own hash up to ±24°. | `CURL.sheet` (`lip`, `plate`, `slant`), `rainbark-curls.js` |
| **The Knock** | The gleam's front lags 0.35 m a radian² toward its sides (was 1.6: a dome), a little crisper and brighter, so it reads as a band riding the trunk's curve. A modest change: at 0.25 s it is still a soft arc. | `KNOCK` |

Verified in the playground on the RTX 5080 Laptop (WebGPU and the WebGL2 backend): rest, L1,
L7, L8 (pearl), L10, L12, the gold and pearl moods, Mistfall, the Climb, a lock, a hard drop, a
triple at 0.45 / 0.75 / 1.2 s, Minimal, Low on WebGPU, Low on WebGL2 at 390 × 844, the phone at
High, 21:9; every console clean. Not measured: frame cost (the GPU was shared with other work all
session, so any timing would be noise; the motes add one small instanced draw with a gobo read
per vertex, the mist one more octave on Medium and up, the canopy one fBm read).

Still open from the critic's list: the canopy at the Bole still reads partly as camouflage (a
structural limit of the canopy as a textured plane); the L12 crowns as pads; a flake now and
then face-on; the Floor's channels.

### The canopy in depth (same day)

The canopy felt flat because it was a picture on one plane (plus a sparse storey 24 m under it),
each leaf mass a 2D blob of one tone, the trunks running straight up through it. Three changes,
on Medium and up (Low and Minimal keep the single plane: their `lite` path):

- **Each mass hangs as a dome** (`CANOPY.relief`). The crown field is a true signed distance, so
  two extra reads a step either way along the sun's azimuth give each mass's slope toward the sun:
  its rim facing the sun glows with the light through it, the rim turned away falls into its own
  shade, over the last few metres of the rim only (its heart stays level: lit from a distance
  field's gradient, a shape shows a crease down its medial axis). Just under the canopy the bevel
  runs deeper and darker, where a dome is seen whole. No screen derivatives: the backdrop is
  branched, and WGSL allows them only in uniform control flow.
- **Three storeys**: a middle one (`CANOPY_MID`, 12 m under the plane) between the plane and the
  old lower storey, each its own pattern and air, domed the same way, so crowns overlap crowns at
  three depths and part as the camera breathes and climbs. `rbStoreys` draws them in ONE TSL
  `Loop` (each storey's constants picked by the index): written twice in JavaScript they took the
  near bark's fragment from 148 to 211 KB of WGSL, past the shader test's 192 KB budget; the loop,
  and handing the trunk path the air its own `rbAir` already computed (`share`), brought it to
  173 KB (the backdrop's to 175 KB, from 150).
- **The trunks climb into the crowns.** The storeys are painted in the backdrop, so the opaque
  trunks drew straight through them. Now a trunk pixel above a storey's plane, whose view ray
  crossed that plane first, is covered by the very leaves the backdrop paints beside it (the same
  function along the same ray, through the same air: no ghost outline), entering each cluster's
  underside, which hangs lower toward its heart (`hang`), never at a level line.

Two things tried and rejected: letting the middle storey come in nearer the eye (at L12 its
clusters were half faded, translucent slabs and a green band across Sister One); and fading a
storey by transparency as the eye climbs to it at all: a half-faded storey hangs over the trunks
as a ghost. Storeys near the eye now THIN instead (`STOREY_THIN`: the clusters shrink and drop out
whole), so the Climb from L11 to L12 never shows a translucent leaf. Captures:
[`rainbark-captures/canopy-pass.jpg`](rainbark-captures/canopy-pass.jpg) (L10 and the L4 band
before/after, L11 and its gold mood); checked at L4, L10, L11, L12, mid-Climb, the gold mood,
Mistfall and the Fog Line (no storeys in the pearl), Medium, Low and Minimal, 21:9, the upright
phone at L4 and L10, and on the WebGL2 backend at L10 and L11; every console clean. Not measured:
the cost (the GPU was shared with other work); the canopy band pays two field reads for the relief
and, where a storey shows, three more and its air; the trunks pay the storeys only above the lower
storey's plane. The near bark's larger fragment also lengthens the WebGL2 backend's first compile
on Medium and up (Low and Minimal are untouched).

## Living pass (2026-11-18): light in beams, leaves as leaves, a grove that never stands still

The fourth pass, from an audit of every part of the theme against fresh captures of `main`
(rest at five storeys, four moods, every event at one or two moments). The bark was the strong
part and is nearly untouched. What the audit found weak:

| Found | Why it read weak |
|---|---|
| The gold air | One even wash of yellow on the sun's side: light through leaves is never even. The three ambient shafts stood far right and did not read against it. |
| The grove behind the card | Ranks of bare grey poles: a eucalyptus forest without one eucalyptus leaf between the eye and the painted canopy. |
| The canopy | A picture on a plane; from the Limb Storey up, flat green pads. |
| The Fog Line's first storeys | A blank white frame (three of twelve levels start there). |
| Time | Four moods of one daylight and the tide. Nothing ever happened by itself except a flock every minute. |
| The Shed's and the Unwinding's fresh ring | A flat lime band: hi-vis tape on the trunk. |
| The chain's beams | Even white slabs. |
| A hard drop, a twist, a level | Next to nothing beyond the bark's own mark. |
| Four lines | The trunks turned lime, and that was all: the biggest ordinary beat was not the most spectacular. |
| A perfect clear's floor | Tan gravel with white squiggles (an isoline of noise: contour doodles). |
| The lorikeets | Three quads a bird. |

### What it added

| What | How | Where |
|---|---|---|
| **The beam field** | The sun through the canopy as beams standing in the haze at every depth (20–150 m), so trunks stand dark in front of some and veiled behind others. One instanced draw of strips along the sun's ray (geometry, never a screen-space god ray), a bundle of rays across each with the vapour drifting through it. Each beam breathes on its own clock (dark 30 % of the time), so the set in the frame keeps changing. Between the beams the crowns shade the sunlit air (`u.airShade`), so the gold side is beams in a deeper gold. Down in the mist (the Fog Line) the beams come on down to the eye: god-rays in the pearl. | `BEAMS`, `beamField` (core), `rainbark-beams.js`, `rbInscatter` |
| **Leaves as leaves** | One instanced draw of one eucalyptus spray built on the CPU (an arching twig, side twigs, sickle leaves hanging from it; a blade of five sections, folded along its rib). Three uses: *sprays* hanging into the top corners of the frame (a storey's own, hung by the lens so every frame shape sees the same, handed up a storey only while out of view); *shoots* sprouting from the boles of every trunk but the Elder and Sister One, at every height; *tufts* round every trunk's top under the canopy. Lit as leaves: the canopy's gobo at the leaf, the sun THROUGH a blade that stands between the eye and it. Each leaf swings from its stalk, harder in a gust. | `FOLIAGE`, `sprayPlace`, `lensEdges` (core), `rainbark-foliage.js`, `standCrowns` (world) |
| **Six moods** | The wheel gains *ember* (the last of the sun: red-gold beams, plum shade) and *dusk* (the blue hour: a share of the motes light up as fireflies, each on its own slow beat). Each mood also sets the beams' strength, the flecks' share and its own sun (elevation and azimuth), so the light's angle turns with the hour. Ten minutes a turn. | `LIGHT_WHEEL`, `wheelValue`, `wheelSun`, `FIREFLY` |
| **Happenings** | Every ~43 s from t = 80 the clock sends one over the grove (or none): a *sunbreak* (beams and flecks swell), a *gust* (leaves toss, leaves come down across the lanes, the flecks slide and ease back), a *mist bank* (the tide lifts, the air thickens). Closed form in the clock. And a leaf lets go of the corner sprays every 1.6 s. | `HAPPENINGS`, `happeningAt`, `LEAF.every` |
| **Sparks** | What a beat throws into the light: one instanced draw of soft specks, a slot each for its whole flight (closed form: drag, gravity, an optional winding round a trunk's axis). A later beat takes spent slots, never a speck in flight. | `SPARKS`, `rainbark-sparks.js`, `spark*` (world) |
| **The Sunshower's bow** | A rainbow standing in the grove behind the trunks: an arch from the left edge up over the card and down into the gold air, a fainter second beyond it; rising with the back-to-back run and with each burst, the sunlit air deepening as the grove wets. A full-screen triangle at the far plane (depth-tested) that is not drawn at all while no bow shows. | `BOW`, `rainbark-bow.js` |
| **The forest floor** | Moss and fern, drifts of litter, wet earth, and ONE river running away through the grove (its course two sines along its run, distance measured square to it), mirroring the gold air, a breath of mist along it. | `FLOOR`, `rbFloor` (sky) |
| **The lorikeets** | A lofted body, beak, long tail and two-panel wings hinged at shoulder and wrist (the hand lags the arm); red and yellow under the wing. On a new level the whole flock goes up the open lanes either side of the card with the walkway. | `LORIKEET`, `rainbark-birds.js` |
| **The ring's blaze** | Wet First Skin glistening along the grain (sap bright in its streaks, deep between them, fuller toward its heart), never a flat fill. | `BLAZE_SAP`, `rbBark` |

### The event language now

Every beat keeps its mark on the bark (the table above) and gains what it throws into the light.
The bigger the beat, the more of the grove answers.

| Event | Bark (as before) | New this pass |
|---|---|---|
| lock | the Peel | a pinch of gold dust and the piece's own colour where the strip lets go |
| hard drop | the Knock | a ring of dust shaken off the struck side, thrown up the trunk; the leaves of the sprays shiver |
| clear ×1–3 | the Shed | sap beads and dust running round each ring with the split; the ring glistens; a triple swells the beams a little |
| four lines | the Great Moult | a storm of sparks down both lanes with the front; the whole beam field swells (most for a back-to-back four) and the colours deepen; then it all falls away over seconds |
| combo | gaps and beams | each new gap drops pollen down its beam; the beams are bundles of rays |
| T-spin | the Unwinding | its strip blazes gold (never a ring's lime); a helix of sparks winding up round the trunk it unwinds from |
| back-to-back | the Sunshower | the rainbow behind the trunks; half again as much rain, against a deeper air |
| perfect clear | the Floor | the new floor; two thirds of the sparks as slow lights rising through the whole grove, from under the frame's foot to over the eye (the quietest of the big moments, and the one that fills the air); the beams reach the floor |
| level | the Climb | the lorikeets go up with the walkway through a veil of specks; the sprays slide down past the eye; the beams swell |
| game over | Mistfall | a blue dusk fog, the sprays silhouettes in it, the fireflies drifting |

Reduced motion halves the sparks and stills the Climb's veil; Reduce flashing scales the beam
swell (`flashScale()`), as it does the crown's flare.

### Tiers

| Key | Minimal | Low | Medium | High | Ultra | Extreme |
|---|---|---|---|---|---|---|
| `beams` | 0 | 5 | 9 | 14 | 18 | 22 |
| `sparks` | 96 | 160 | 280 | 420 | 560 | 700 |
| `sprays` / `boughs` | 8 / 0 | 12 / 110 | 16 / 240 | 22 / 420 | 26 / 560 | 30 / 720 |
| `lorikeets` | 0 | 0 | 3 | 6 | 7 | 8 |

Minimal draws no beam field and therefore keeps its air unshaded (`u.airShade` 0): the old even
gold, never a darker air with nothing in it.

### Verified

- **Captures** (private headless Chrome on the RTX 5080 Laptop, 30 fps cap): rest at L1, L4, L6,
  L7, L8, L9, L10, L12; all six moods; the three happenings; every event at one or two moments;
  WebGPU and the WebGL2 backend at High and Low; Minimal and Medium; 390 × 844; 21:9. Every
  console clean.
- **The real game** (headless Chrome, real key presses, 30 fps): Rainbark on WebGPU at High, 54
  hard drops over 34 s, two game overs and two mornings, sparks in flight, console clean (one
  game-mode warning from the harness's own re-switch).
- **Cost** (playground, 1920 × 1080, RTX 5080 Laptop, capped at 30 fps, so a relative reading):
  High 0.93 → 0.97 ms of GPU a frame at L4 (two interleaved pairs), 0.93 → 0.99 at L12; Low
  unchanged (0.57). Not measured uncapped or on an integrated GPU.
- **Cold start** (fresh Chrome profile, time to ready): the WebGL2 backend at Low 16.2 / 17.8 s on
  `main` against 14.6 / 16.4 s here, at Medium 21.0 against 22.4 s; WebGPU at High 7.0 against
  4.9 s. No measurable change.
- **Tests**: `tests/unit/rainbark-living.test.js` (19: the field is a prefix on every tier; a
  beam's breath never steps; happenings are the clock's alone and ease in from nothing; each beat
  spends sparks and the bigger beats spend more; a later beat never moves a speck in flight; the
  beam swell orders single < triple < four < back-to-back four and falls away; the bow eases; no
  spray goes up a storey in view on any frame shape from a phone to 21:9; no shoot stands on a
  painted face; the scene never changes after it is built). The shader gate builds the new
  materials to WGSL and GLSL at Minimal and Ultra.
- **Gates** (on the branch): typecheck clean; lint ratchet at baseline (432, none in
  `src/themes/rainbark/`); TS ratchet and architecture fitness at baseline; boundaries clean;
  theme lifecycle audit passed; the 15 Rainbark test files (342 tests) pass; the full unit suite
  (26,799 tests) passes but for `tts-recorder-e2e`, `records-view` and
  `game-over-modal-result-compatibility`, which fail on this machine on `main` as well (seven
  other files timed out in a run beside 84 other node processes and pass alone); `npm run build`
  with the boot closure OK; IP strings OK; perf budgets and release gates pass.

### The critic's round

An independent critic (an agent that saw only the captures: 31 frames of the pass as it stood,
and the old ones beside them) scored it **environment 6.5, events 5.5**, and was right about most
of it. What it found, and what was done the same day:

| It said | Done |
|---|---|
| The rarest moments are weaker than four lines: the Sunshower is sparse dashes in full sun with a faint bow pasted on the nearest trunk; the Floor only "turns the bottom darker" | The bow is an arch behind the trunks (drawn at the far plane, depth-tested), twice as bright; half again as many drops; the sunlit air deepens as the grove wets (`BOW.wetShade`). The floor is lit (`FLOOR.sun` 0.55 to 0.9, lighter moss and fern, a brighter river) and two thirds of the sparks rise through the whole grove |
| A single, a triple and a twist are one effect: a neon lime band | The ring's blaze is shorter and dimmer and the row's own colours come in at once (`SHED.ripen` 0.6 to 0.46 s, `blazeLight` 1.1 to 0.78); a twist's helix blazes gold (`BLAZE_SAP.twist`) |
| The rays are hard-edged searchlights, brightest beside the card | Softer bundle (`BEAMS.rays.depth` 0.62 to 0.34, a wider smoothstep), broader beams, dimmer (`k` 1.9 to 1.5), kept twice as far from the card (`BEAMS.card`) |
| Noon, gold and pearl are nearly one frame | Each mood has its own sun (`LIGHT_WHEEL.moods[i].sun`: degrees on the zone's elevation and the azimuth), so the beams' slant and the flecks' stretch turn with the hour (steep at noon, long and low in the ember), and stronger hues; dusk is darker |
| The Fog Line's frame is game over's frame: blank grey-white | Mistfall is a blue dusk with the fireflies drifting in it (`MISTFALL.colors`, `MISTFALL.night`); the beams in the mist are stronger (`BEAMS.pearl`, `sink`) |
| Level 1, the first impression, is the dullest frame | Buttress Deep takes warm light (its sunlit haze, mist and underglow warmer, flecks 0.06 to 0.12, saturation 0.85 to 0.97, its beams at 0.85) |
| The same leaf spray in the same corners on every level; a spray slides down behind the card on a level-up | Every storey hangs its sprays its own way (`FOLIAGE.near.vary`, hashed from the storey); none hangs over the card |
| A lock and a hard drop are the same curl with a few sparks | A knock shivers the leaves of the corner sprays (`shiver`, by how far the piece fell) and throws more dust |
| The Climb's birds are tiny paper darts | Nearer and a third larger up the Climb's lanes |
| The canopy from the Limb Storey up is flat green slabs | Inside a storey's mass, its leaves: lit boughs beside dark hollows, a leaf-scale speckle, the sun through a bough (`STOREY_LEAVES`, one fBm read at an explicit level in `rbStoreys`). The slabs' outlines are as they were |

Left as it found them (see Open): the canopy's scalloped outlines, the far trunks as bare poles, the hero
trunk's lime under dusk, a triple's curtain against the Set's, the bright core between the card
and the stats panel (the picture's light source since the first pass).

### Traps met

- **A beam added to bright air is invisible.** The gold air stood near its roll-off; a beam's
  light on top of it vanished in the shoulder. Shade the air between the beams and let the beams
  bring the light back (`u.airShade`; gotcha #805).
- **A river drawn as an isoline of noise has rings.** `|noise − 0.5| < w` draws contours: closed
  loops and doodles. A river has one course: measure the distance to an analytic curve (gotcha
  #1319).
- **A fringe of sprays across the whole top edge is a pelmet.** Gather them in clumps in the
  corners; hang them from above the frame with the twig coming down into it.
- **A storey-wrapped thing pops when the lens sees more than a storey at its depth.** An upright
  phone sees 1.29 × depth of height against 0.94 at 16:9. Hang by the lens (`sprayPlace`) and hand
  it up only while it is under the frame's foot (gotcha #704).
- **Crown boughs scattered in the air under the canopy float.** Leaves need wood: stand them on
  the trunks.

### Open

- The painted canopy at the Limb Storey and Crown Light is still a picture on planes: its masses
  now carry leaves (`STOREY_LEAVES`) and the shoots and tufts break it up, but its scalloped
  outlines are the old ones (the critic's second-worst finding).
- The far grove's trunks are still slim poles of one girth; the hero trunk's lime patch stays
  luminous under dusk; a triple's curtain of quills and the Set's are the same tangle; the
  brightest air stands between the card and the stats panel.
- The bow is hidden behind the card at its top: what shows is its two feet.
- The river reads as a pale band from Buttress Deep; it has no reflections of the trunks.
- Blender was not used: its MCP did not answer during the pass (the application was running and
  was left alone). The spray and the bird are built in code.
- The theme icon and `docs/theme-screenshots` were not re-baked.
- Cost was not measured uncapped nor on an integrated GPU.

## Reproduce

Playground (`npm run dev:playground`, then `playground.html?effect=rainbark&…`):

| Frame | Query |
|---|---|
| rest | `t=55&level=4` |
| with the board | `t=55&level=4&board=1&locks=10` |
| a lock | `t=55&level=4&board=1&locks=8&event=lock&piece=L&u=0.15&row=12&eventAge=0.3` (and `1.4`) |
| a hard drop | `t=55&level=4&board=1&locks=6&event=drop&piece=O&u=0.3&row=17&dist=18&eventAge=0.25` |
| a triple | `t=55&level=4&board=1&locks=10&event=clear&lines=3&row=16&eventAge=0.75` (and `1.8`) |
| four lines | `t=55&level=4&board=1&event=quad&row=16&eventAge=1.3` (and `4.2`) |
| a chain / the Set | `t=55&level=4&board=1&combo=6` / `event=release&peak=7&eventAge=1.2` |
| a T-spin | `t=55&level=4&board=1&event=twist&lines=2&u=0.2&row=13&eventAge=2.0` |
| back-to-back | `t=55&level=4&board=1&b2b=2` |
| perfect clear | `t=55&level=4&board=1&event=perfect&eventAge=5&sheds=700` |
| the light wheel | `t=10&level=4` (morning) … `t=110` (noon), `t=210` (gold), `t=310` (ember), `t=410` (dusk), `t=510` (pearl); or hold one: `mood=dusk` |
| the icon | `t=55&level=4&icon=1&iconFov=30&iconYaw=24&iconPitch=8&event=lock&piece=I&u=0.2&row=8&eventAge=0.45` (square) |
| the motes alone (third pass) | `t=55&level=4&parts=sky,fx&noPost=1` |
| a mood (living pass) | `t=55&level=4&board=1&mood=ember` (or `dusk`, `gold`, `noon`, `pearl`) |
| a happening | `t=55&level=4&board=1&happen=sunbreak&happenAge=6` (or `gust`, `mistbank`) |
| the bow | `t=55&level=4&board=1&b2b=3` |
| the Climb's flock | `t=55&level=4&board=1&event=levelUp&eventAge=1.2` |
| the beams bisected | `t=55&level=4&tune=beamGain:2,airShade:0.3` |

Real game: `?skipIntro=1&unlockAll=1`, then pick Rainbark; capture flags `rainbarkTime`,
`rainbarkFixedDt`, `rainbarkParts=sky,trunks,mist,curls,fx,life`, `rainbarkFalseColor`,
`rainbarkForceWebGL`.

## 2026-12-16 · The flowering gum and its visitors

This pass updates the bird, lighting and timing notes above. The existing camera climb,
peeling bark and clearings around the board were worth keeping. At the same level and
clock time, the earlier grove had a nearly white gap around the sun, small isolated tufts
on bare poles, and little depth in the falling leaves. The birds were hardest to follow.
A flock could vanish behind a screen mask or restart when the level changed.

### What changed

- Smaller colour breaks, fine vertical grain, torn edges and a narrow rim give the outer
  bark and younger layers different surfaces. Larger sprays hang in groups at different
  heights. Against them, the falling leaves have a wider blade and a lit fold.
- Wider gaps between rays keep some cool shadow in the sunlit mist. At low tide the
  last metres of a trunk fade into the billow behind it. The haze must run to the same
  depth as that billow, even when the mist plane is below the mesh. The fade goes away
  when a perfect clear exposes the moss, leaf litter and ripples in the river.
- The six lighting moods now take 74 seconds each. Weather has a separate clock with
  quiet intervals, sunbreaks, gusts and banks of mist. The first opportunity is at
  21 seconds. The drifting lights pick up colour as dusk comes on.
- The piece faces keep their palette. A stronger edge and slightly less gloss help them
  read against the bright air. Pollen trails use the space alongside the board and score
  panel, and pass behind the flowering bough. A fixed pool limits overlapping accents.
  Reduced motion lowers the trail intensity and skips new passing flocks.

| Play | Visual cue |
|---|---|
| Lock and hard drop | A patch of bark peels. An impact adds a short amber fan. |
| One, two and three lines | One curling edge, two parting leaves, then a higher three-colour fan. |
| Cascade and twist | Later waves rise farther and shift hue. A twist winds three strands up the affected trunk. |
| Four lines and perfect clear | The spectrum falls from the crown. A perfect clear opens the floor and sends two waves of light upward. |
| Combo, release and back-to-back | Shafts build with the chain. Dropping it sends lights down. A consecutive difficult clear brings windblown rain and a bow. |
| Level and game over | A flock rises with the camera. Mistfall cools the scene and brings out the fireflies. |

### Birds and source assets

[The Blender script](../scripts/blender/rainbark/aviary.py) builds a rainbow lorikeet,
scarlet macaw, azure kingfisher and flowering gum branch. Run it in an empty Blender
scene with the script's file path set as `__file__`. It writes an editable copy to
`.playground-shots/rainbark/aviary.blend` and the packed game asset to
`src/themes/rainbark/rainbark-aviary.json`. The latter ships with the theme. Each bird
has ten joints, layered pinions, a folding correction and ten named poses.

[The flight controller](../src/themes/rainbark/rainbark-flight.js) blends joint rotations
between beats, glides, flares and rest poses. A visitor can hop, look or preen before
launching. It remembers its own perch when the camera climbs. Passing groups and
rising birds have separate slots so a level change leaves an existing flight intact.
A normal launch varies the schedule. A fixed-time capture uses the grove seed.
The branch and all active birds share one indexed draw. Switching species replaces one
slot's vertices. Between arrivals only the joint transforms change.

### Repeat the visual checks

Use `npm run dev:playground` and append these options to
`playground.html?effect=rainbark&maxFps=30`. The board in the playground is a layout
guide. Check the active piece and preview queue in a real single-player run as well.

| Check | Options |
|---|---|
| Approach, landing and departure | `&level=1&demo=1` or `&level=1&t=3.3` for the landing flare |
| Macaw, same framing as the earlier review | `&level=4&t=55` |
| Perfect clear behind the perch | `&level=4&t=55&event=perfect&eventAge=2.2&board=1` |
| Phone, WebGL2 | `&quality=Minimal&forceWebGL=1&board=1&level=1&t=9` at 390 × 844 |
| Mid-climb | `&level=4&t=55&event=levelUp&eventAge=1.6&board=1` |
| Light cycle | `&level=4&t=0`, then 74, 148, 222, 296 and 370 seconds |

The checks covered Chrome WebGPU on NVIDIA Blackwell, Chrome WebGL2 and simulated
portrait sizes. The frame cap was 30 fps. Uncapped performance, physical phones and
integrated GPUs remain unmeasured.
