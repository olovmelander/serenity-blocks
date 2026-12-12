# Tornado — the prairie supercell

Implemented 2026-10-09 on `feature/tornado-masterpiece`, with Three.js 0.186.1. A from-scratch
rebuild: it replaces the earlier theme in full (five TypeScript modules that drew an orange
funnel of additive ribbons, a striped ground ring and wind-streak sprites on a black ground).
Tornado keeps its identity — a funnel wound with ribbons of light — and everything else is new.
This document records the shipped design and what was verified. It is a reference, not a backlog.

## The picture

A wheat field at the end of the day, under a supercell. The storm's base turns overhead, wound
tighter toward its dark heart; past its far edge the air is clear, and the low sun stands in
that gap behind rain shafts, lighting the field and the underside of the cloud from the side.
Left of the gameplay card the tornado comes down: a rope of condensation hung from the wall
cloud, its foot wandering in a skirt of dust, boards and shingles turning round it. A power line
runs out to the horizon on the right, for scale. Round the lens the wheat is real geometry,
leaning toward the funnel with the inflow.

The card sits in the middle of the frame, so the picture is composed round it: the funnel in
the free space on its left (the world reads the live card rect and stands the funnel in the
middle of that space), the sun low on the right, the cloud above, the field below.

## The one idea

**The funnel keeps what the board feeds it.** Every locked piece is drawn into the tornado and
becomes a ribbon of light in the piece's colour that winds up the funnel and stays for about
half a minute. A clear makes the funnel let them all go at once. That is the old theme's
ribbons, kept as the signature and tied to play: the state of the funnel is the recent history
of the board.

## Event language

| Play | The storm |
| --- | --- |
| Lock | A burst opens at the card's edge, at the piece's height: sparks in the piece's colour leave it, fly out over the field as short streaks and into the funnel's foot. When they arrive the funnel lights a ribbon of that colour that climbs it. Under the piece's column a gust ring in the same colour runs out through the wheat (the stalks lie down as it passes). The ring starts out in the field, never under the lens, and is a line, not a wash of colour. Straw is kicked up out of the wheat at the card's foot on the piece's side. |
| Hard drop | The same with more sparks' light, a wider, faster ring, a flicker in the cloud and a jolt of the lens; the field is slammed: straw in the piece's colour and puffs of dust thrown up at both feet of the card, and a gust at the lens (more chaff in the air, faster). A quick hand's drops throw less and less, straw alone. |
| Clear | The funnel lets its ribbons go: they flare and shoot up into the cloud, which lights from inside. Lightning comes down beside the card, one channel per line, each with a ring through the wheat where it lands. The channels are aimed at screen columns that the card, the HUD and the funnel leave free. Three lines also send a crawler along under the deck overhead. |
| Four lines | The funnel swells into a wedge, and a low wall of dust rolls out from its foot across the field and over the lens; the picture bends as it passes. The storm's heart beats: a ring of light in the colours the funnel holds runs out through the base, and four crawlers fan out across the whole sky one after another. |
| Back-to-back | Twin channels either side of the funnel, and the funnel takes the strike: light runs up it from the foot through every ribbon it holds. |
| Perfect clear | The storm breaks. The funnel lets go of everything it holds and of the ground, and is drawn up under the wall cloud; the deck parts from the sun's side and the light floods the field; the wind drops. A few seconds later the wall cloud lowers a new funnel and it touches down (a ring of dust through the wheat). On four lines this crowns the quad's own storm. |
| T-spin | The funnel spins up, and a twin comes down out of the base in open sky on the far side of the card: a thin rope that writhes to the field, touches down with a ring of dust and is drawn back up. More lines keep it down longer; a second twist while it is down fattens it. |
| Chain of clears | The storm's fury, eased in and let go slowly: the funnel thickens and turns faster, more debris lifts, the dust skirt grows, the wheat lies down, the cloud winds faster and turns green at its heart, the cloud flickers more often, the rain thickens. Once the chain is long, thin satellite vortices circle the foot and wind into the stem, and the lens is buffeted. |
| Level up | The hour turns one step, with a stroke of lightning: golden hour, ember dusk, green sky, blue hour, storm night, first light, and round again. The hour is wound on by hand: the deck races for a moment, a band of sun runs in across the field from the horizon to the lens, and lightning crawls the base. |
| The clock, with no play at all | The same wheel turns by itself, slowly, whatever the level: one hour in 100 s, resting 15 s on an hour and on its way to the next for the other 70 s. A level-up is a step added on top of where the clock has carried the light (`wheel = clock / 100 + level − 1`), so the colours never wait for a level. The storm has clocks of its own besides (see "The living storm"). |
| Run over | The funnel lets go of the ground and is drawn up under the wall cloud; the storm dims and waits. |
| New run | The funnel lets go of what it holds and the light eases back to golden hour; the first piece brings the funnel down onto the field. |

## How it is built

All of it is generated: no models, no textures on disk, no compute. One 256² noise texture is
baked on the CPU when the scene is built (four fBm fields, one per channel).

- **`tornado-sky.js`** — one dome, drawn after the ground so only pixels that show sky pay for
  it. Each ray meets the cloud base (a plane): the deck is read there in coordinates wound round
  the funnel, faster toward the middle, as two cross-faded phases so the winding never runs out.
  A second read toward the sun gives each lobe a lit and a shaded side. The gap, the sun's disc,
  the rain shafts (and one heavy curtain that always hangs just left of the sun), the shelter belts on
  the horizon and the sun's shafts are closed-form.
- **`tornado-funnel.js`** — the funnel is a grid wrapped into a tube in the vertex stage (centre
  line: a rope anchored under the cloud; radius: a stem, a flare into the wall cloud, a foot).
  Nothing is marched. The column is soft because its opacity falls with the angle between the
  wall and the eye, torn by two noise reads that turn with the funnel and rise with the
  updraught. A wider tube is the veil torn off it, a third the dust skirt, a fourth the dust
  front, and two or three thin ones the satellite vortices of a long chain. The ribbons are drawn in the body's fragment from a bounded uniform table. Debris is
  instanced quads flown in the vertex stage.
- **`tornado-field.js`** — the ground is one disc shaded per pixel (gust sheen, cloud shadow, the
  funnel's long shadow, the gust rings); the near wheat uses instanced ears among strips that share the same
  gust field and rings. Poles and suspended wire ribbons share one mesh.
- **`tornado-fx.js`** — the burst at the card is one quad per flight; sparks are instanced streaks whose place is a function of the flight's
  start time (a Bézier out over the field, then a helix up the stem), so a frozen clock replays
  them exactly. Ten lightning channels share a draw. A strike writes the path,
  five branches and two points of light into its slot.
- **`tornado-world.js`** — owns the state and writes it to the shared uniforms once a frame;
  **`tornado-core.js`** holds the numbers (the hours, the funnel's profile, the path of a
  channel) and is three-free; **`tornado-post.js`** is the post stack (bloom on a hue-preserving
  knee, the shock ripple, lens fringe, calm zones behind the card and HUD, one filmic tone map).
- **`tornado-director.js`**, **`tornado-composition.js`** — the gameplay intake and the layout
  reader, as in the other rebuilt themes.

`params.ts` is still TypeScript and still in the typecheck island (ADR-0010, amended).

## Live controls

The Themes tab's Tornado sliders keep their settings keys (`tornadoThemeParams`), so saved
values still load. What they move now: storm light (tint of the sun and what it lights), wind
speed, funnel girth, rope sway, lean, cloud flare, bloom, bloom radius. The defaults leave the
scene as authored; a unit test holds `params.ts` and the world's reference values together.

## Tiers

Every tier keeps the whole picture and every event (`tornado-quality.js`). Lower tiers drop the
deck's winding shear and relief, the funnel's veil and fine streaks, bloom and MSAA, and draw
fewer stalks, debris and sparks (wheat: 5,000 at Minimal, 48,000 at High, 90,000 at Extreme).
The power line is the same in every tier (16,416 vertices in one draw; it was 4,104 at High).

## Reproduce

```
npm run dev:playground
/playground.html?effect=tornado&t=14&orbit=0                          rest
/playground.html?effect=tornado&t=14&orbit=0&board=1&locks=6          the funnel holding six ribbons
/playground.html?effect=tornado&t=14&orbit=0&board=1&locks=5&event=quad&eventAge=0.3
/playground.html?effect=tornado&t=14&orbit=0&board=1&locks=4&combo=7  a chain
/playground.html?effect=tornado&t=14&orbit=0&board=1&level=2|3|4      the other hours
/playground.html?effect=tornado&t=65|115|165|215|...&orbit=0          the clock alone, on level 1
/playground.html?effect=tornado&demo=1                                a looping script of play
```

In the game: `?tornadoTime=<s>`, `?tornadoFixedDt=<ms>`, `?tornadoParts=sky,ground,wheat,props,funnel,debris,motes,bolts`,
`?tornadoFalseColor=1`, `?tornadoForceWebGL=1`.

Frames at `t=14` or earlier rest on the level's own hour; later ones show where the clock has
carried the light.

The icon is the playground frame `effect=tornado&icon=1&t=14&orbit=0&locks=6&iconFov=44`,
centre square, baked to a 512 px circle. Superseded 2026-10-23 by the storm holding two ribbons ([THEME_ICON_AUDIT_2026-10-23.md](THEME_ICON_AUDIT_2026-10-23.md)).

## Verification

Done on 2026-10-09 on the development laptop (RTX 3070, Electron 38), other sessions running:

- Playground, WebGPU: rest, locks, hard drop, two- and four-line clears, perfect clear, level
  up, a held chain, the four hours, 16:9, 21:9 and a 450 px portrait frame. Console clean.
- Playground, WebGL2 backend (`forceWebGL=1`) at High and at Minimal: same picture, console
  clean.
- The real game on the dev server: the theme starts, real hard drops reach it (six ribbons
  held after seven drops), a four-line clear releases them and strikes beside the card, a live
  quality change rebuilds in place. Console clean.
- The clock alone, in the real game: with the theme's clock stepped fast (`?tornadoFixedDt=50`) and
  no line cleared, the HUD stays on level 1 while the light goes golden hour (3 s) → half-way
  to ember dusk (51 s) → ember dusk (101 s) → half-way to green sky (149 s) → green sky
  (197 s) → on its way to blue hour (247 s). Console clean.
- Phone emulation (`scripts/validate-mobile-webgl2.mjs`, software WebGL2) at Low and at Minimal:
  pass, and its landscape, portrait and effects screenshots show the whole scene (no black
  blocks, no missing part).
- Unit tests: `tornado-core`, `tornado-world`, `tornado-theme`, `tornado-director` (117 tests; two of
  them hold the clock's turn: the light moves on any level with no gameplay, and a level step is
  added on top of it).
- Local gates on the worktree: lint ratchet, typecheck, TS ratchet, architecture fitness, theme
  lifecycle audit, boundaries, perf budgets, the production build with its boot-closure guard,
  ip-strings, pages-artifact and release gates, all green. The full unit suite ran once: 800 of
  801 files, the one failure being `odyssey-level-briefing` (it expects "250,000" and this
  machine's Swedish locale prints "250 000"; it fails the same way on untouched main here).

Not done: no perf-lane reading and no frame-rate measurement on an integrated GPU or a phone
(the playground showed about 130 fps at High on the RTX while other sessions were using it);
the theme was not played by a person for a full session, and not in local multiplayer or
Odyssey.

## Second pass (2026-10-21): the funnel, the horizon and the wheat

Branch `feature/tornado-overhaul`. Three things read as rendered rather than real.

| Before | After (High, native WebGPU) |
| --- | --- |
| ![before](tornado-captures/storm-before.jpg) | ![after](tornado-captures/storm-after.jpg) |

- **The funnel** (`tornado-funnel.js`) was a smooth grey tube: lit by which side faced the
  sun, its opacity a clean gradient to the rim. It now carries striations, the bands of
  condensation wound round it and rising with it (a read stretched along the winding), lighter on
  the bands and thinner between them; wisps torn off its limbs; a darker side away from the sun
  (lit with the square of the facing, so the terminator is an edge) and a wider glow where the
  sun stands behind a limb; and dust dragged up its lower third. **The debris cloud** at its foot
  was a tall translucent cone with a polygon outline: it is a heap that bulges above the ground
  and rounds off, eaten away at its top by billows and soft at its silhouette, on a finer mesh.
  **Debris** were small squares: they are ragged shards, and one in three a long board.

  | Before | After |
  | --- | --- |
  | ![funnel before](tornado-captures/funnel-before.jpg) | ![funnel after](tornado-captures/funnel-after.jpg) |

- **The shelter belts** (`tornado-sky.js`) were one row of identical rounded bumps that read
  as tents. They are now two lines of trees: crowns of their own heights on two spacings merged
  (trees of many widths overlapping), a few tall poplars, some gaps, a ragged top edge, the far
  line lower and lost in the haze, both in stretches broken by open fields. The edge is
  anti-aliased by the pixel's angle.
- **The wheat** (`tornado-field.js`) was flat ribbons. Each ear carries rows of grain up its
  length, rounded across the stalk and catching the low sun (faded to their mean where a row is
  under a pixel), and the stem is greener and darker low down in the crop's own shade, so the
  field reads as ripe wheat with depth.

![A chain of seven](tornado-captures/storm-chain.jpg)

**Checks.** `tests/unit/tornado-shaders.test.js` (new) builds every material in the storm and the
post's output through the WGSL and GLSL node builders at High and Minimal, under a 48 KiB stage
budget; it catches a JS number handed to a TSL method (the tree belts' first build did that, and
only the browser had said so). Playground on native WebGPU (RTX 5080 Laptop) and WebGL2: the four
hours, six ribbons, four lines, a chain of seven, Minimal, Low, Extreme and portrait 390 × 844,
clean consoles. GPU p50 at High on the same server, main against this branch: 0.66 and 0.52 ms
(within the probe's noise; the probe reads low for this scene, so the two are only compared).

## The power line runs on (2026-10-26)

Olov: "in the tornado theme we need to fix the powergrid lines, they just ends abruptly!" The
wires were only strung between the poles the tier drew (5 to 9), so they stopped dead on the
nearest pole's cross-arm, and at Minimal and Low the line also stopped at its last pole about
400 m out. The cross-arms were also turned the wrong way, about 58° to the line instead of
square across it, so the outer wires hung off the arm ends.

The line is now laid out in `tornado-core.js` (`POWER_LINE`, `powerLinePole`,
`powerLineAttach`, `powerLineWire`) and is the same in every tier:

- **Near end.** A pole stands behind the lens (never drawn); its span runs past the lens to the
  nearest pole, so the wires leave the frame at the right edge, rising as they come closer. That
  span is cut into 32 segments, not 8, and kept thin.
- **Far end.** Thirty poles run out to about 2.8 km, where a pole is under 5 px tall at 1080p. Past
  halfway the line dissolves into the haze and is gone by the last pole, so there is no end to see.
- **Arms.** Each arm is square across the line and leans with its pole; the wires rest on it.
  Leans past the ninth pole stop growing.

Tests (`tornado-core.test.js`): every span meets the next on the same arm; the near wires leave
the frame through its right edge at 4:3 to 32:9 (rest camera, fov from `fovForAspect`); the last
pole is under 5 px; the arms are square and the wires sit on them. Checked in the playground at
Low, High and Ultra, 2485 × 1245, 16:9 with the board mock and 2538 × 760, with clean consoles.

![Before and after: the wires stop on the near pole; now they run on out of the frame](tornado-captures/power-line.jpg)

## Third pass (2026-11-16): the living storm

Branch `feature/tornado-living-storm`. Olov asked for the theme to become one of the game's most
stunning, varied over time, with every event its own and the biggest the most spectacular, while
staying smooth and readable.

**The audit.** The picture was one storm at one moment: the same cone in the same place, the same
deck, an even field, and only the hour turning. The cloud base was a flat sheet of streaks with no
structure; the field one tone to the horizon; the funnel hung from nothing (no wall cloud), and
its dust skirt read as a glass bowl. The air at the lens never moved (the inflow showed only in the
wheat). Most events were the same two gestures, lightning and a dust front, at different
strengths: a twist only spun the funnel, a level-up was a stroke and a colour change, a perfect
clear was a quad with a brighter gap, a lock's ring ran out behind the card where it was never
seen, and the end of a run did nothing.

![The funnel's kinds through the six hours](tornado-captures/living-kinds.jpg)

**The living storm** (every clock its own, none sharing a period with another, so the picture
never repeats in a session):

- **The funnel's kinds** (`STAGES`, `stageAt` in `tornado-core.js`): cone, stovepipe, wedge,
  elephant trunk, rope, and aloft (it lets go of the ground and hangs under the wall cloud until
  the next cone comes down: a touchdown, with a ring of dust through the wheat). One kind every
  47 s, resting on each for 42 % of it. One profile makes all of them (`taper` is new: how much
  wider the funnel is aloft). A chain plants a funnel that hangs in the air.
- **It travels** (`roam`): nearer and further (±25 % of its range) and across the room beside
  the card, never over it, eased in after the first quarter minute.
- **The wall cloud** (`kind: 'wall'`): a squat block of cloud under the base that the funnel hangs
  from, darker than the deck, its torn foot and sunward flank lit.
- **The weather** (`weatherAt`): the rain core drifts along the horizon and thickens and thins,
  the storm's edge breathes so the bright gap opens and narrows, fields of mammatus come and go
  overhead, and every 167 s a squall crosses the lens (rain streaks, the far deck hazed).
- **The deck**: tiers round the mesocyclone (uneven arcs whose sunward slopes catch the low sun),
  mammatus pouches overhead on the sun's side, high cirrus where a parted deck shows the sky, the
  sun's disc barred by thin strata, broader and fewer shafts low over the field.
- **The field**: pools of sun drifting across it (fields of light half a kilometre wide with
  pools of thirty metres in them, passing over the stalks at the lens), tramlines running toward
  the funnel.
- **The air** (`tornado-air.js`, the new `air` part): chaff on the inflow past the lens, thin at
  rest and thick when the storm is wound up; the straw a landing piece throws; the squall's rain.
  All are lit things with cover (#1702), wrapped in a box of air round the lens on a drift that
  wraps exactly, so nothing is simulated and a seek replays it.
- **Two new hours**: storm night (the last ember in the gap, the storm lit by its own lightning,
  which also crawls the base) and first light (pale lemon gap, peach under the lobes).

**The events** are in the table above. What is new, each its own gesture: straw at the card's feet
(lock, hard drop), crawlers under the deck (three and four lines, level-up, the dark hours), a
ring of light through the base (four lines), light up the funnel (back-to-back), the twin (twist),
the storm breaking and a new touchdown (perfect clear), the deck racing and a band of sun (level),
the funnel drawn up (run over). The biggest moments stack the most: a four-line back-to-back is the
wedge, the dust front, the ring through the deck, four crawlers, twin channels and the surge up the
funnel together.

![Hard drop, three lines, four lines, twist, back-to-back, perfect clear, new level, run over, squall](tornado-captures/living-events.jpg)

**Readability and cost.** Nothing new is drawn over the card except what passes behind its calm
zone; the straw is thrown from its feet outward. A burst limiter (`burstPower`, `PUFF_POWER`)
keeps a quick hand's drops from piling dust into a bank at the card's foot (found in a real run).
Streaks have a pixel ceiling as well as a floor (#1713). Every flash-like addition (crawlers, the
ring through the deck, the surge) is scaled or thinned under Reduce flashing, and the travel,
lapse and gusts are held back under reduced motion. Tiers: every tier keeps every part and event;
chaff, straw and rain counts rise with the tier (`tornado-quality.js`); the mammatus needs the
fine-detail tier, its lit side the relief tier. The twin and the rain are parked and warmed with
the satellites and the dust front.

**Checks.** `tests/unit/tornado-storm-life.test.js` (new, 23 tests: the kinds, the weather's
bounds, the crawler path, the tiers, the session opening as composed, the touchdown, the roam,
the drift's wrap, the rain, the straw and its limiter, the crawlers per clear, the ring through
the deck, the twin, the storm breaking, the level's lapse and band, the surge, the run's end);
the shader gate builds every material (chaff, bursts, rain, wall, twin included) on both backends
at High and Minimal under the 48 KiB budget (largest: the sky's GLSL fragment, 25.1 KiB).
Playground on native WebGPU (RTX 5080 Laptop): every kind at every hour, every event, a held
chain, a squall, 21:9, and 390 × 844 portrait; on the WebGL2 backend at High and Minimal; Low and
Minimal on WebGPU. Consoles clean. The real game: two single-player runs with real key presses
(48 and 33 hard drops), console clean of anything from the theme. GPU time at 1080p, 30 fps cap,
the playground's demo script, main against this branch: p50 0.50–0.54 ms against 0.58–0.59 ms
(and 0.58 ms with a squall and the wedge).

**Open calls for the owner** (mine, not decided): the rope and elephant trunk lean a long way at
the top in a tall frame; the hard drop's sparks are still the old cyan streaks (only the straw is
new); the mammatus is a stylisation and shows only when its field is up; the twin is pale in the
bright gap; the squall's rain is subtle at 1080p.

## December 2026 ? light across the prairie

### Audit

At the same golden-hour frame the old cloud base, funnel and wheat all tended toward brown.
The column looked pale against its parent cloud. Its rotating streaks could slide across the
surface, and the transparent skirt left a hard line where the funnel met the field. The wheat
lost its shape in the foreground. Distant shelter belts read as a single cutout. Thin wires
broke up at small resolutions. The night squall lost its rain against the dark sky.

The storm already had six forms, a six-hour colour cycle and a strong connection to play.
Each piece left its colour in the storm. The main weakness was how often different actions
produced a similar burst or a bigger version of the same lightning. The layout-aware camera,
protected areas behind the well and score, and the winding and release of ribbons were worth
keeping.

### Changes

- Sun breaks and a slower bank of cold air vary independently of the hour and funnel shape.
  Look for the ripple below the shelf, shadows between cloud lobes, frayed light shafts
  and a low sun interrupted by thin cloud. The far ridge, uneven treelines and pinpoints
  of light remain visible as the sun sets. The darkest hours pick up silver rain.
- The funnel's shading follows the twist of the mesh. Scattered light catches folds along
  its sunward edge. Rolling dust rises outside the skirt, with tumbling boards and straw
  catching light at different heights. The twin has its own narrow streaks.
- Gusts travel through the wheat. Close stalks include grain, leaves and awns. The nearest
  poles have braces and insulators. Wires move most at midspan and stay fixed at the ends.
  The solo well takes its edge colour from the storm, with sunset amber for the queue.
  The seven piece colours and danger state stay intact.

| Moment | What to watch for |
| --- | --- |
| Lock and hard drop | A tight coloured trail versus two spreading fans, a gust and straw from both sides of the well. |
| Single and double | The first lands toward the funnel. Two alternately light each flank when the layout allows. |
| Triple and quad | A crawler crosses the cloud base on three. Four sends out a double wave of light, branching strikes, a fan of crawlers and a dust front. |
| Cascade | Further waves pick up speed, gain channels and turn violet. The longer pause between a double's strokes applies only to the initial wave. |
| Twist | A short spin calls a rope funnel. Clearing rows sustains its touchdown and adds ground strikes. |
| Combo and chain break | The storm gathers coloured bands and satellite vortices. Breaking the chain releases them in sequence. |
| Back-to-back | Bolts flank the funnel as a surge lights the column from below. |
| Perfect clear | Light pours through the opening, with a spectral halo and sun dogs. The funnel lifts before the next touchdown. |
| Level and run transitions | Advancing the hour sweeps light across the grain. Game over cools and dims the scene. The next run restores golden light. |

### Cost and replay

The near stalk is 173 vertices and 168 triangles. Rebuild it with
`blender --background --python scripts/blender/tornado_wheat.py -- src/themes/tornado/tornado-wheat-mesh.js`.
Each instance replaces fifteen twelve-vertex strips. The new stalks and the rolling dust each
add one instanced mesh. Branches, the light at their source and the glow at touchdown reuse the
bolt pool. The High sky fragment measured 36,153 bytes in the GLSL builder, within 48 KiB.

For a matched frame use `playground.html?effect=tornado&t=14`. Append
`&event=cascade&combo=3&locks=6&eventAge=0.36` to see the third wave or
`&event=unwind&combo=6&locks=6&eventAge=0.72` to see a chain break.

### Verification

The theme picker uses a 1024 px square capture at
`effect=tornado&t=14&orbit=0&icon=1&iconFov=44&locks=1&event=lock&color=ff7a1a&eventAge=4`.
The golden and orange locks keep Odyssey?s passage in the same warm light as the field.
Use the crop and grading from the [icon audit](THEME_ICON_AUDIT_2026-10-23.md).
The master is a 512 px disc with a matching AVIF.

Checks covered WebGPU and WebGL2, High and Minimal, portrait, a live single-player run,
all event replays and a reduced-motion quad. The final 1280 ? 720 High demo at the 30 fps cap
recorded a median frame interval of 33.3 ms and a 95th percentile of 34.9 ms across 190 intervals.
The longest interval was 134.3 ms on a shared machine. Only six GPU timestamps were available.
This checks pacing under the cap and cannot establish sustained 60 fps.

Both game captures come from the same five keyboard drops. The back-to-back picture shows
the effect triggered directly to test the visibility of the falling piece, ghost, queue and score.
The remaining pictures use the isolated scene.

| [Original sunset](tornado-captures/december-before.jpg) | [Revised sunset](tornado-captures/december-sunset.jpg) |
| --- | --- |
| ![Sunset before](tornado-captures/december-before.jpg) | ![Sunset after](tornado-captures/december-sunset.jpg) |

| [Solo play](tornado-captures/december-gameplay.jpg) | [Back-to-back effect](tornado-captures/december-back-to-back.jpg) |
| --- | --- |
| ![Solo play](tornado-captures/december-gameplay.jpg) | ![Back-to-back](tornado-captures/december-back-to-back.jpg) |

| [Perfect clear](tornado-captures/december-perfect.jpg) | [Night squall](tornado-captures/december-squall.jpg) |
| --- | --- |
| ![Perfect clear](tornado-captures/december-perfect.jpg) | ![Night squall](tornado-captures/december-squall.jpg) |

## Earlier captures

![In game: play, six ribbons after seven hard drops, a four-line clear](tornado-captures/desktop-ingame.jpg)

![A hard drop's burst, sparks in flight, six ribbons held; a three-line clear, four lines, the dust front](tornado-captures/events.jpg)

![Rest, a chain of four, a chain of eight](tornado-captures/chain.jpg)

![Ember dusk, green sky (in a chain), blue hour (in a clear)](tornado-captures/hours.jpg)

![The clock alone in the real game: level 1 throughout, 3 s to 247 s of storm time](tornado-captures/clock-ingame.jpg)

![The clock alone, level 1: 14, 40, 65, 90, 115, 150, 185, 215, 250, 285, 315 and 365 s](tornado-captures/clock.jpg)

![High on the WebGL2 backend, Low, Minimal on WebGL2](tornado-captures/tiers.jpg)

![Portrait](tornado-captures/portrait.jpg)
