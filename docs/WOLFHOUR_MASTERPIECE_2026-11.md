# Wolfhour — the masterpiece pass (2026-11-16)

> **December 12 update** · [Winter wolves, cottage and event review](wolfhour-masterpiece/winter-coat.md)
> covers the current rig, Blender sources, ridge placement, captures and performance checks.
> The November notes below describe the earlier silhouette pass.

Olov asked for a thorough audit of Wolfhour and for it to become one of the game's most stunning
themes: the background, colours, light, animation, UI, the wolves and every event; a night that
keeps changing as you play; much better wolves with far more variety in how they look, move and
behave (prowling, running, howling, packs of different sizes); every event its own mark, the
biggest ones the most spectacular; smooth and readable throughout.

Branch `feature/wolfhour-masterpiece`. Earlier passes: [the moonlit night](../reports/wolfhour-moonlit-night/README.md),
[the wolves come alive](../reports/wolfhour-wolves-alive/README.md),
[the hours of the night](THEME_MOOD_CLOCKS_2026-10.md). Every hour and every event was captured on
`main` first (playground and the real game, private dev server, headless Chrome on the RTX at
`maxFps=30`).

Before (main, left) and after (right), the same moment:

![before and after](wolfhour-masterpiece/before-after.jpg)

The pack, before and after:

![the pack before and after](wolfhour-masterpiece/wolves-before-after.jpg)

## What the audit found

- **The wolves were dark cut-outs.** One flat near-black coat (`0.0045, 0.006, 0.0105`) with a
  hairline of rim: no volume, no markings, every wolf the same animal. At close range the capsule
  rig read as a sausage dog: thick legs of one radius, a short snout, small ears, a thin tail.
  Each wolf had its own material (five pipelines-worth of identical shaders).
- **Little variety in what they did.** Five wolves, all fixed in place but the scout, which walked
  the same path every 96 s. Nothing ran, nothing prowled, no group ever crossed the frame.
- **The mountains were camouflage.** The snow/rock split came from isotropic noise blotches, so
  the two great walls looked mottled rather than carved: no ribs, no gullies, no fall line.
- **The events were the old cosmic theme's.** A lock was a puff of white star-burst sprites, a clear
  a pale beam and a grey smear across half a range, a chain a fog-white "rift" over the right massif
  (`combo-0300`: the right half of the frame went milky). They had nothing to do with a moonlit
  valley, and in the real game they hid the wolves.
- **The pieces were seven silvers** within ΔE 5 of each other (I `#ddeeff` … J `#708090`): hard to
  tell apart on the board, and nothing of the valley in them.
- **The night changed only its colours.** The five hours tinted the light, but the weather, the sky
  and what lived in it were the same all night.

## What changed

### The wolves

![the wolves](wolfhour-masterpiece/wolves.jpg)

- **One material for every wolf** (`wolfhour-wolf-material.js`). The rig's capsules now carry a
  depth toward the viewer, a coat tone and a fur length (`CAPSULE_STRIDE` 12, `CAPSULE_COUNT` 28).
  They live in one float table (a `DataTexture` read with `textureLoad`, the same on WebGPU and
  WebGL2), a row per wolf; the row is the mesh's own number (`uniform().onObjectUpdate`). The
  shader still unions the capsules into one outline, and now also takes, under each pixel, the
  nearest capsule's rounded surface as a smooth maximum: a depth and a normal. So the body has
  volume: the moon lights back, head and shoulders, the belly keeps the snow's bounce, far legs
  stand back in the dusk, and the coat's three colours follow the tones (dark saddle, grey flanks,
  pale legs, cheeks and chin). The outline frays into tufts that lie back along the body where the
  fur is long (ruff, britches, brush) and stays clean on the legs and the muzzle.
- **A truer anatomy** (`wolfhour-wolf-rig.js`): slimmer legs, a deeper chest and a brisket, a lean
  loin, a longer lower neck, tall pointed ears, a cheek ruff, a three-part brush with a dark tip, a
  shorter, deeper muzzle. `WOLF_SHAPE` builds each wolf its own way (girth, ruff, brush, ears, legs,
  head, muzzle) without moving a joint.
- **Coats and builds** (`wolfhour-wolf-coats.js`): timber, black, white, tawny, silver, smoke and
  ash, as albedos lit in the scene's own moonlight (a white wolf's back is as bright as the snow it
  stands on). The pack wears five different coats; travellers are dealt coats and builds per visit.
- **Gaits**: walk, trot, a low **prowl**, and two gallops, **lope** and **run**, with the bound and
  the rock of a gallop (the hind paws strike, then the fore, then the wolf is in the air). A
  standing body now sinks onto its legs when a paw is out of reach (a long stride, a bound, a paw
  down a slope) instead of a leg being drawn out (the old rig stretched lower legs by up to 4.5
  units on a downhill trot).
- **The pack at home** is five: the lead (big grey), the sitter (old tawny), the young wolf (smoke),
  and new, the **mate** (silver) lying on the near face of the spur, and the **yearling** (ash, all
  ears and paws) that cannot keep still: it plays, digs, listens, stretches, and turns round to the
  moon to howl. Low keeps four, Minimal three.
- **Travellers** (`wolfhour-wolf-travel.js`, pure functions of time):
  - the **foreground ridge** gets a visit every 48 s; every other one is the scout's, the rest are
    drawn (never the same kind twice running): a **hunt** (four or five wolves loping across the
    whole frame in file), a **prowl** (two wolves stalking in low, freezing with a paw raised,
    creeping, then breaking into a run), a **pair** (one stops to look at you, then lopes to catch
    up), a **chase** (two yearlings bounding flat out, tails up) and a **lone wolf** that walks in,
    sits down and howls by itself, twice, then trots off;
  - a **far file** of four or five small wolves trots up the right massif's skyline and over it;
  - the **white wolf** comes up over the left summit beside the moon, stands, sits, howls on its
    own and goes; a four-line clear, a perfect clear or a fever calls it up at once.
  - Running wolves kick snow up behind them and leave their breath behind them.
- Narrow screens keep the scout's visits only (the ridge is too steep to cross), and no far file.

### The valley

- **Mountains carved down the fall line** (`wolfhour-landscape-bake.js`, `fallLineRelief`): great
  buttresses with sharp crests and broad flanks, flutes between them, a fine ribbing, now and then a
  band of cliff across. Snow lies in the gullies and on the faces that lean back; the steep flanks
  and scoured crests show the rock, more of it lower down and on reaches the wind has stripped; the
  snow line runs far down the gullies in tongues. A steeper moonlight ramp splits every rib into a
  lit flank and a shaded one.
- **The night's weather by the hour** (`wolfhour-night-director.js`, `WOLFHOUR_WEATHER`): clear and
  still under the silver moon; a low ribbon of northern lights and glittering air at deep midnight
  (with the star band at its clearest); snow in the wolf's hour; flakes on the wind in the
  alpenglow; gold dust under the hunter's moon. Each breathes on its own slow beat.
- **The pieces** wear the valley's colours (`wolfhour-tetrominos.js`): moon silver, northern-lights
  green, the hut's ember, dusk violet, ice blue, alpenglow rose, granite blue. Every pair stays
  ΔE > 16 to full, protan, deutan and tritan sight (the test pins it); the palette gate reads 0/7
  in the usual bands.

![the hours](wolfhour-masterpiece/hours.jpg)

### Every event its own mark

Accumulating (`shared/swell.js`): fast play lifts a light, it never restarts one.

| Event | What the night does |
| --- | --- |
| Lock | A ring of sparkle runs out over the snow from where the piece came down. |
| Hard drop | The same, stronger and wider, with the gust off the summits. |
| 1 line | A band of moonlight sweeps across the ranges, left to right, lifting the mist as it passes. The pack turns to look at you. |
| 2 lines | Two bands, the second coming back the other way. |
| 3 lines | And a ribbon of northern lights low over the far range. |
| 4 lines | The **howl**: the pack (and the scout, if it stands at its lookout) howls one after another; arcs of pale light leave every muzzle and widen toward the moon (`wolfhour-voices.js`); the northern lights hang their curtains for as long as the howl lasts; the air glitters; the white wolf comes up onto the summit and howls with them; the wolf across the valley answers. |
| Chain | Every step past the second feeds the lights a little more (and the young wolf bows). |
| Twist | A **snow devil**: the loose snow beside the board whirls up into a turning column that climbs and thins (`wolfhour-snow.js`); a breath of diamond dust. |
| Back to back | The answer: the far wolf howls alone, a band of moonlight comes back from the right, the lights flicker up. |
| Perfect clear | The crown: the northern lights over the whole sky, the air full of diamond dust, the white wolf on the summit, a hunt loping across the foreground ridge, and the howl. |
| Level up | An hour passes in a breath: the stars wheel about their pole and streak, the cloud is swept on, a hunt lopes across the ridge, and the night eases an hour on. |
| Fever | The lights and the glitter stay up while it lasts, the pack howls in chorus, the white wolf stays. |
| Run over | The night settles under falling snow, until the next run's first piece. |

The old star bursts, beams, rifts and waves are not built wherever the node materials run (their
pools are empty); the meteors, the moon's corona rings and the halo stay.

![events](wolfhour-masterpiece/events.jpg)

![the white wolf](wolfhour-masterpiece/summit.jpg)

In the real game (a 75-second run with real key presses, the new piece palette):

![in game](wolfhour-masterpiece/game.jpg)

## Tiers and backends

![WebGL2, Low, Minimal](wolfhour-masterpiece/tiers.jpg)

- **Minimal**: no aurora, no snow, no far file, three wolves at home, one ridge wolf; the arcs and
  the white wolf remain.
- **Low**: two aurora curtains, fewer flakes and crystals, four at home.
- WebGL2 matches WebGPU (one integer-fetch loop over the table on both; the shader test builds every
  new material to WGSL and GLSL at High and Low).
- **Reduce motion**: no travellers, no stars wheeling, bands of moonlight brighten the ranges in
  place instead of travelling, arcs come half as often and widen slower; a wolf that would turn
  round to the moon to howl faces it from the start.

## Cost

Playground at 1600 × 900, High, the RTX at the 30 fps cap: CPU p50 1.8 → 2.2 ms per frame at rest,
2.1 ms with the aurora, snow, dust, arcs and a perfect clear all on; GPU timestamp p50 0.17 → 0.20
ms at rest, 0.22 ms with everything on. Low with everything on: CPU 1.8 ms, GPU 0.16 ms. All wolves
are one pipeline; the aurora, arcs, snow, dust and devil are parked (not drawn) while idle and are
warmed with the theme's other parked effects.

## Traps (new gotcha rows #1403, #1710)

- **Rays in noise are rain unless they are wide.** The first aurora read as a curtain of falling
  rain: the ray read was at 0.005/unit, a few pixels per streak at 1600 px. Half the frequency and
  a bright hem along the foot made it read as light.
- **A self-lit creature in a self-shaded world glows** unless its key light is the world's: the first
  GPU port lit the wolves at moonlight 1.0 while the snow's lit colour is 0.27/0.33/0.47, and the
  silver scout shone like a ghost. Coats are albedos, and the key light is the terrain's lit snow.
- **A body standing on IK legs needs a sink**, or a stride longer than the leg reaches draws the
  lower leg out (tests pinned the bone lengths and caught it). Sink only while standing: applied
  while lying down it popped the mate's legs by 8 units a frame.
- **`sample()` returns one kept object**: a test that keeps a reading to compare with a later one
  must copy it.

## Verification

- `tests/unit/wolfhour-night.test.js` (new, 41 tests): visits, itineraries, the hunt, the prowl,
  the lone howl, the far file, the white wolf, coats and builds, the piece palette under four kinds
  of sight, every gait inside the quad with every bone its own length on four grounds, the gallop's
  bound and rock, builds that move no joint, the director's answers by event size, sweeps, ripples,
  accumulation, the wheel and Reduce motion, the run's-end snow, one material and one table, the
  pack at home, the howl's voices, the ridge's visits and the dash, the far file and the summoned
  white wolf, no traveller jumping a frame, the aurora, arcs and snow by tier, and every new
  material built to WGSL and GLSL with no warning and no unassigned read.
- All 12 Wolfhour test files: 205 tests pass. Typecheck clean, lint ratchet at baseline, the TS
  ratchet locks in three new `@ts-check` files, palette gate and URL catalog pass.
- Captures: playground (every event, every hour, zoomed wolves and travellers, WebGL2, Low,
  Minimal, portrait) and the real game (every event fired through the theme's handlers, and real
  runs played with key presses): zero GPU validation errors or console errors (the game's own
  SteamCloud warnings aside).

## Playground

`effect=wolfhour` takes `event=lock|drop|clear|double|triple|howl|combo|crash|twist|b2b|perfect|level|over|dash|summon`
with `eventAge`, and `aurora=`, `reach=`, `snow=`, `dust=`, `wind=` to hold the weather. Travellers
on the schedule: the hunt at `t≈68-80`, the far file at `t≈100-115`, the white wolf at `t≈44-90`
(climbing until ~48, going down from ~86),
a chase at `t≈162`, a prowl at `t≈354`, the lone wolf at `t≈450`. Zoom with
`zoom=<k>&zoomX=<x>&zoomY=<y>` (pack near `612, -176`, summit near `-640, 300`).

## Follow-up (2026-11-17): a silver aurora

Olov asked to try the northern lights in silver instead of green. The curtains (`wolfhour-aurora.js`)
now hang in the moon's own light: a bright silver hem at the foot, a cool silver veil, a faint
blue-lilac top, each as bright as the green it replaces, and tinted by the hour's moonlight
(`uGlow`), so they turn honey under the hunter's moon and rose at alpenglow. Silver against the
night's blue needs more light than green to show at all, so deep midnight's own faint ribbon was
lifted (`WOLFHOUR_WEATHER` aurora 0.4 → 0.7). The howl, the perfect clear and the fever are
unchanged in timing and reach; together with the silver howl arcs the sky now answers in one colour.
Captured on WebGPU and WebGL2, High and Low, landscape and portrait, every hour; console clean.

Green (left) and silver (right), the same moments: the curtains held up, a howl, a perfect clear.

![silver aurora](wolfhour-masterpiece/silver-aurora.jpg)

## Follow-up (2026-11-17): the white wolf no longer pops

Olov saw the wolf on the highest summit "pop away" and appear and disappear strangely while
playing. Two causes:

- **Every call restarted its climb.** A fever's chorus calls the white wolf up every 2.2 s, but
  its rise took 2.6 s, and each call began the rise again from below: it got 93 % of the way up
  and vanished, every 2.2 s, for as long as the fever lasted. A four-line clear landing while it
  rose or went down cut it the same way.
- **It faded in front of the snow.** It stood 10 units in front of the crest and sank only 26
  units (it is ~55 tall), so "coming up over the crest" was a see-through wolf sliding up out of
  the white face.

Now (`wolfhour-wolf-travel.js` `moonWolfAt` / `summonMoonWolf`): it stands 18 units *behind* the
summit's crest (the massif's face lies at most ~9 units behind the crest just under the skyline,
at every tier), so the mountain hides all of it below the skyline. It walks up the far side
from 48 units to the left and 72 below, out of sight, and comes over the top, its climb easing
onto the summit; at the end of its stay it turns round and walks back down out of sight. A call
from play trots it up if it is away, holds it on if it is climbing or up (a fever keeps it there),
and if it is already going down it comes back once it has gone over. Calls are kept as stays
merged with its own visits into one timeline, so it can only appear or vanish when out of sight.
Under Reduce motion it stays where it stands and fades in and out.

Verified: a probe of the old rule (`up` 0.93 → 0 every 2.2 s under a chorus); a new test drives a
chorus, calls at every stage of its own visit and random clears, frame by frame, and checks it
only comes or goes out of sight and never jumps; the pack test checks it starts its climb wholly
below the crest. Playground captures on WebGPU and WebGL2, console clean:

![the white wolf's climb](wolfhour-masterpiece/summit-climb.jpg)

## Follow-up (2026-11-17): smooth under play

Olov: some event effects felt like "popping back and forth", the howling and other things for the
wolves. Every event looked right alone; the pops came from events meeting. Two CPU probes replayed
a busy 10-minute run frame by frame, one through the pack (the theme's real calls: glances,
quads, back to backs, combos, two fevers, level-up runs, a perfect clear) and one through the
night director, old code against new:

| What | Before | After |
| --- | --- | --- |
| The scout snapping round at its lookout (a howl held its turn back, then let go in one frame) | 4 × 42-unit jumps | 0 |
| A howl level stepping in a frame | 4 | 0 |
| Heads nodding down and straight back up in a fever chorus (≥ 0.15 within 1.2 s) | 114 | 0 |
| Moonlight bands / their glow cut off for a newer band (frame jump at 240 fps) | 1.08 / 1.50 | 0.02 / 0.04 |
| Sparkle ripple cut off by the next lock (at 240 fps) | 0.56 | 0.05 |
| Run's-end snow on a quick restart | 0.30 | 0.001 |

What changed:

- **The howl** (`wolfhour-wolves.js` `howl()`): a quad while the note is falling takes it up from
  where it is (the old note keeps sounding underneath, so wolves that hear it late, by their own
  delay, fall to the same level and rise; nobody dips). After a note held as long as a howl goes
  (5.4 s) the pack draws a real breath: the note falls away and the next begins 0.6 s after it has
  gone. It used to begin a fresh note at once under the falling one, so every head nodded every
  ~6.6 s of a fever.
- **Travellers** (`follow()`: `settled`, `joins`; `scoutAt`: `settled`): what a wolf on the ridge
  does only while standing, joining the pack's howl and turning to look at you, eases in after it
  stops and out before it turns or moves on, instead of switching on and off.
- **Two songs at once**: the wolf across the valley hears the chorus 1.9 s late; its own answer to
  a back to back now starts from wherever its head is and holds until the chorus is up there. The
  white wolf's own song and the chorus combine as "either", so a hand-over never dips the head.
- **The night director**: a band of moonlight or a sparkle ripple still lit when a newer one needs
  its slot fades out (0.35 s / 0.18 s) and the newer one begins as it goes; the run's-end snow
  carries on from wherever it is when a run ends or begins.
- **The theme's event energy** (`effectState`, stepped in by every lock and clear): what the eye
  sees is now `effectShown`, eased up over a few frames (two stages of 0.06 s) and following the
  energy's own decay down. The ranges' moonlight, the sky, the mist, the bloom and the camera's
  approach wear it; the camera's shake stays a jolt.
- **Moon rings, arcs, the snow devil**: with the corona's ring slots full, a new ring waits for the
  first to run out instead of cutting it; a howl arc's slot is reused only once its arc has faded
  (Low and Minimal cut them mid-air under a full chorus); a second twist swells the devil over
  0.35 s, and one in its second half fades it out over 0.25 s before the next rises.

Tests: `tests/unit/wolfhour-smooth.test.js` (busy play through the pack: nothing jumps a frame, no
howl steps, no nod in the chorus; the director at 240 fps; the devil; the arcs on Low; the eased
energy). All five fail on the old code. `wolfhour-effect-accumulation.test.js` now expects a full
ring pool to queue rather than cut. Playground (twist, perfect clear) and a real-game run in
headless Chrome on WebGPU: no errors beyond the browser's autoplay notices.

## Open calls (my own, if asked)

- The arcs of the howl are a stylisation; plain breath alone would be more literal.
- The pieces now carry colour where they were silver: the board reads far better, but it is a
  change of character.
- The white wolf and the far file are small at 16:9 by design; they are discoveries, not events.
- The wolves were redesigned in the capsule rig and the CPU preview (`wolf-preview.mjs`-style),
  not modelled in Blender: the shader's smooth union keeps them one silhouette at every size, which
  a mesh would not.
