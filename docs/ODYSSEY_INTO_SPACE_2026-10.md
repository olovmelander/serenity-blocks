# Odyssey — the journey into space (2026-10-24)

**A plan in five steps, and the record of each as it lands.** Olov: *"I am still not happy with
the transition from the clouds into the space, are we not supposed to get over the clouds, not
having the clouds fade away right in front of us? And how can we improve the reveal of the planet,
and other space things and also really make the Aurora to fit into all of this. I think there is
potential to really improve this visually to make it become a visually perfect journey into
space."*

## What the player saw

The journey's own idle drift from late chapter 5 (p 0.64) into chapter 6, live, a frame every
5 s. Chapters 5 and 6 drift at 4.2 × 0.55 ≈ 2.3 u/s, halved within 0.03 of the boundary
(p 0.7543), so the passage takes about four minutes.

- **0:00–1:50, the clouds.** The rail rises only ~150 u through this stretch (the eye from
  y ~990 to ~1140), while the cumulus stand from ~830 to ~2030. The eye stays among them. As the
  sky went black the departure first thinned their paint (from p 0.59), then shrank each mass
  toward its own centre until it was gone (p 0.695–0.73). So the clouds dissolved in front of the
  eye and never sank below it. Only past the boundary, when everything was already the void's
  colour, did the world shrink away beneath the eye.
- **~1:50, the aurora.** It rose as a wall of curtains across the horizon, just beyond a flat,
  dark band of cloud (the cloud bank's horizon band). It was still up on the left when the black
  hole arrived at ~2:40.
- **~1:50, the planet.** It faded in at a fixed seat, low right, in front of the aurora and on top
  of the cloud band. Nothing said it was huge and far away.
- **2:30–3:00, the rest of space.** The Milky Way, the nebula and the black hole faded in one
  after another while the aurora was still up.

![Before: the drift from ~1:55 to ~4:05 (p 0.742–0.84), every 5–20 s: the aurora wall over the dark cloud band, the planet low right in front of it, then the Milky Way, the nebula and the black hole](images/odyssey-into-space-2026-10-24/ch5-ch6-space-before.jpg)

## The plan

1. **Climb above the clouds.** *Done (§1).*
2. **A round Earth below.** One curved planet replaces the flat dark band, the straight limb line
   and the shrinking flat world: the cloud sea on it, a thin glowing atmosphere at its edge, and
   an orbital sunset along that edge. As the eye climbs, the limb curves and drops, and the Earth
   sinks out of the bottom of the frame instead of vanishing. The dusk light on the cloud tops
   belongs here too (see §1, *Moved to step 2*). *Done (§2).*
3. **The aurora on Earth's night side, seen from above.** Green ribbons lying on the curved night
   side, curtains rising toward the eye, following the curve; it slides away with the Earth and is
   gone before the black hole arrives. One aurora: the airglow line and the green light on the
   clouds come from it. *Done (§3).*
4. **The planet rises over Earth's edge.** No fade: a thin sunlit crescent and the tips of the
   rings first, then the whole ringed body clears the curved horizon over ~20–30 s of drift.
   *Done (§4).*
5. **Then deep space, one thing at a time.** As the Earth falls away, the stars, the Milky Way and
   the nebula come up, then the black hole grows, each in clear sky. *Done (§5).*

Step 1 stands alone; step 2 is the backbone of steps 3 and 4. Each is iterated in the playground
first and checked on the live drift (`scratchpad odyssey-drift.cjs` + `sky-probe.js` in the
2026-10-24 session; the recipe is the ch2 drift probe's).

## §1. The climb above the clouds (2026-10-24)

**What changed.**

- **The eye climbs.** From late chapter 5 the world shrinks toward the sea-level point beneath the
  eye. A world shrunk by `s` about that point looks exactly like the same world seen from `1/s`
  times as high, since a perspective view has no scale. So the near cumulus sink below first, the
  far ones after, the island falls away and the horizon drops
  (`world/odyssey-world-act-gate.js` `worldClimbScale`, driven by the board through
  `setClimb`). The climb opens 0.22 of the sky chapter before the act edge (p 0.665, after the orb
  at 0.653) and runs to the visibility gate (p 0.7765), where the world is a speck straight down,
  as the old post-boundary recession left it. It is even in the logarithm of the height (a
  smoothstep of it): each doubling takes about as long as the last. It replaces the recession
  (`worldDepartureRecede`, `worldRecedeScale`).
- **Every world material shades in the climb's frame.** The materials were written for an
  identity group, and their haze, detail and fades all measure distances. A shrunken world shaded
  on its shrunken distances looks like a model, with crisp distance and little haze. So inside
  `createOdysseyWorld`, `positionWorld` and `cameraPosition` are three's nodes taken into the
  group's own frame (`inClimbFrame`): there the world keeps its size and the eye stands as high as
  the climb has taken it. Outside the climb the frame is the world frame. The ground lattice
  centres on the rail's track in the same frame.
- **The sky dome keeps its size.** It is in the world group and only looks along directions, so
  `setClimb` counter-scales it; shrunk with the rest it would come into view as a ball below the
  eye.
- **The world ends in the sky.** The sea is drawn out to the camera's far plane (a straight cut)
  or, high in the climb, to the clipmap's square, and the dome shows the sky below the horizon
  past it. Through the departure the far sea fades with the world and the dome with the horizon,
  so in the climb the sea read as a grey slab with a pale band beyond it. Over the last stretch
  before the drawn edge the sea and the ground now take the dome's own colour for their
  direction (`meltIntoSky`), so the cut and the square's corners vanish into the haze and the
  limb glow sits just above. It runs in a uniform branch only while the departure runs, so the
  rest of Act II pays nothing for it and keeps its horizon.
- **Removed:** the atmospheric thinning (`worldAtmosphericThin`, `setAtmosphericThin`, the field's
  paint collapse and its shrink) and the departure's shrink of each mass to nothing
  (`uFieldGone`). The masses keep their size and their sculpted paint, and fade with the horizon
  as before.
- **The playground follows the game:** `?effect=odyssey-world&p=0.70` pins the rail and runs the
  board's departure (the colour fade and the climb) from the same functions; `&climb=0` leaves it
  out for an A/B.

**Measured.** The eye's height over the sea, against the tallest cumulus top (1,743 over the sea), eye heights from the live drift:

| p | eye over the sea | the climb (×) | as seen from |
|---|---|---|---|
| 0.665 (climb opens) | 743 | 1 | 743 |
| 0.69 | 774 | 1.6 | 1,274 |
| 0.7037 (orb 34) | 793 | 3.0 | 2,342 |
| 0.7238 | 826 | 8.3 | 6,835 |
| 0.7543 (the boundary) | 875 | 33 | 29,192 |
| 0.7765 (the gate) | 909 | 50 | 45,435 |

On the live drift the cumulus are seen sinking below the horizon from ~0:40 to ~1:20
(p 0.677–0.715). The frame's mean brightness follows the old curve to within ~4 luma at every
station (the climb is a touch brighter at p 0.714–0.718, where the far sea now melts into the lit
horizon), so the departure's smooth darkening and the 5→6 seam are as they were. Console clean
(WebGPU, RTX 5080 Laptop).

![Before (top) and after (bottom) at 0:40, 0:51, 1:01, 1:11 and 1:21 of the drift (p 0.677–0.714)](images/odyssey-into-space-2026-10-24/ch5-climb-before-after.jpg)

**Not changed (steps 2–5).** The cloud bank's horizon band, the aurora, the airglow line, the
planet's reveal and the rest of space are as they were. From ~1:25 the frame looks as before.

**Moved to step 2: the dusk light.** Gold, then rose light on the cloud tops as the eye rises
needs a keyframe between the colour script's `cloud-deck` and `edge-of-space`, and that breaks two
of the script's tested rules: every air horizon converges on one blue hue, and only the two
declared seams may turn the hue fast. It belongs with the orbital sunset, where the light is
designed with the Earth.

**Tests.** `odyssey-world-act-gate` (the climb: full size until it opens, which is after the sky
begins to deepen; above every cumulus top by orb 34 on the real camera; even in the logarithm of the
height with no step; a speck at the gate; fractions survive a re-layout; driven by the board).
`odyssey-world-climb` (new: the point beneath the eye holds still while the rest draws in; the sky
dome keeps its size; identity outside the climb; the ground, the sea, the sky and the cloud field
build on WGSL and GLSL with nothing said, nothing stringified, and no var read before it is
assigned). `odyssey-world-lints` (every material reads positions and the eye in the climb's frame;
the cloud field's offset is the drift and the breath). `odyssey-ground-lever` follows the melt.

**Cost.** No new draws, pipelines or textures. A few multiply-adds per world fragment for the
climb's frame; the melt only while the departure runs.

## §2. The round Earth below (2026-10-24)

**What changed.**

- **One planet below the eye** (`composition/odyssey-orbit-earth.js`, `createOrbitEarth`). It is
  one exact sphere, solved per view direction in Earth radii with the eye at the origin, and drawn
  on a backdrop sphere round the camera. A ray meets it where `(k d.y)² > h(2 + h)`. The altitude
  of the ray's closest approach is negative exactly inside the disc, and that one number
  anti-aliases the limb and drives the rim.
  - **The surface** is a sea of cloud: broad weather systems, clear ocean between them, and detail
    octaves that fade where they fall under a pixel. It is white in sunlight, orange then red
    along the terminator, dim slate at night, and it sinks into the air toward the limb.
  - **The rim** is a thin band of air just outside the limb: blue on the day side, red under blue
    where the sunset meets the limb, deep blue at night, with a faint airglow line.
- **Its schedule** is `orbitEarthAt(p)`, in fractions of chapter 6's span, so a re-layout carries
  it.
  - It arrives over the world from the horizon down (p 0.690–0.712), its limb at the flat
    world's own horizon dip (5.4°). See *The seam, reworked* below.
  - The eye keeps climbing: the limb dips to ~12° by the boundary and ~45° as the Earth sinks out
    (p 0.807–0.818).
  - The sun sets at the eye (it crosses the horizon at p ≈ 0.735, is −7° at the boundary and −18°
    later), so the terminator comes in over the horizon ahead and passes under the eye. The
    journey flies into the night.
  - The view leans down 26° on a lens 8° wider (`resolveJourneyFraming`), so the Earth and the
    next orbs both fit. It is held to p 0.766 and back on the rail by p 0.799.
- **This is the dusk light moved from §1.** The gold, then rose, light lands on the Earth's cloud
  sea (p 0.70–0.736), designed with the sunset, not as a colour-script keyframe. The script's
  horizon and seam rules are untouched.
- **It replaces three things:**
  - the cloud bank (`odyssey-cloud-bank.js`, a flat dark band painted above the horizon);
  - the world dome's straight limb line, whose glow and airglow now yield to the Earth's rim
    (`setEarth`);
  - the flat world under the planet. The world's surfaces show the Earth in place and its clouds
    go into it (see *The seam, reworked*); once they have (p 0.722), the board switches the world's
    surfaces, cumulus, heroes and forest off, and nothing on screen changes.
- **Draw order.** The Earth is the nearest thing in the sky: in front of everything in space,
  behind the journey.
  - It draws at renderOrder −0.5: after the sky domes, before every transparent thing at 0 or
    above.
  - While the world shows it, its backdrop sits at 1,650 u, behind the world (it shows only past
    the world's drawn edge; the world shows the Earth on its own surfaces).
  - Once it covers the world it comes in to 320 u, inside every far hero (every part of the giant
    is ≥ ~600 u away while the Earth shows) and outside any orb seen over its disc.
  - A depth-only twin (`occluder`) marks the disc in the depth buffer. So the star shells, the
    nebula, the giant's rings and the black hole are hidden behind the planet by depth, whatever
    their own draw order.
  - **Found on the way:** at renderOrder 0.5 the Earth was drawn after the orb glass (transparent,
    renderOrder 0), so an orb passing over the disc lost its glass shell. That happens when orb 36
    passes at p 0.775. Drawn at −0.5, the orbs and the rail's glow stay in front.
- **Playground:** `?effect=odyssey-orbit-earth&p=0.755` shows the game's own height, sun and aurora
  at that progress, looking along the rail's bearing. `alt`, `sunEl`, `aurora`, `pitch` and `yaw`
  override them.

### The seam, reworked (2026-10-24, same day)

Olov, on the first version: *"now the earth just pops in and does not feel connected to the world
with the clouds … feel totally disconnected to the world with mountains ocean and clouds."*

**What the player saw** (the drift, p 0.689–0.718, top row below):

- The climbed world had become a grey slab. Its sea was one hazy grey-blue plane with a straight,
  kinked drawn edge under the horizon glow, and the shrunken cumulus read like rocks lying on it.
- At p 0.712 the Earth appeared whole, in one frame: a saturated blue planet with large white
  weather. It had faded in behind the world's sea, hidden by depth, and showed only when the world's
  surfaces were switched off.

**What changed.** There is no switch any more. The world becomes the Earth in place:

- **The Earth's look is one function of the view direction** (`earthLook` in
  `odyssey-orbit-earth.js`), on one shared state. Its backdrop draws it, and while it arrives the
  world's own materials draw it too (`orbitEarthOver`).
- **It comes in from the horizon down.** A front sweeps from its limb to the nadir as it arrives
  (`frontSin`, p 0.690–0.712, eased so it crosses the frame's lower half by ~0.700). Behind the
  front, and a little ahead of it, the world's sea and ground show what the Earth shows in that
  direction (`meltIntoSky`): the world's own air just ahead of the front, the planet behind it.
- **It arrives in the world's air.** Just behind its front it wears exactly the colour the world
  gives its far sea and sky there (`hazeFor`, the world's own shader expression), and clears
  within a few degrees behind the edge (`veil`). The planet comes up out of the haze line as the
  line rolls toward the eye.
- **The cumulus stay real clouds.** They are not melted by the front. They stay in front of the
  Earth and lit over it (the departing world's fade toward the void no longer greys them while the
  Earth is there), and the climb takes them down below the eye. Only once they are small
  (p 0.703–0.722, `cloudsAway`) do they go into the Earth, melting into what it shows behind
  them, never into the sky in front of the eye.
- **Only then is the world switched off** (`covers`, p 0.722), under a planet that already looks
  exactly as it does. Only then does the Earth come in to 320 u with its disc in depth, before the
  ringed giant's reveal at 0.725.

**Measured.**

- The frame's mean brightness runs smoothly through the seam: 115, 122, 98, 89, 83 at
  p 0.689, 0.699, 0.706, 0.711, 0.717.
- The largest step left in 0.68–0.735 is the sunset darkening the Earth's day side around
  p 0.73: −79 luma per 0.01 p, over ~15 s. The pop version measured −150 there.
- The world's materials build clean on WGSL and GLSL with the Earth's look inside them
  (`odyssey-world-climb`).
- The Earth's look runs only in a uniform branch while the Earth is there, so the rest of Act II
  pays nothing for it.

![Before (top) and after (bottom), the live drift at p 0.689, 0.699, 0.706, 0.711 and 0.717](images/odyssey-into-space-2026-10-24/ch5-earth-seam-before-after.jpg)

**Tests.** `odyssey-orbit-earth` pins the new contract:

- it arrives from the horizon down, wearing the world's air until its front has crossed the
  frame's lower half;
- it takes the world's clouds into it only after that;
- it covers the world only once they have gone and it has fully arrived, before the giant shows;
- it stays behind the world while the world shows it, and comes near with its disc in depth once
  it covers.

## §3. The aurora on the night side (2026-10-24)

**What changed.**

- **One aurora.** It is the Earth's: an oval round a pole that lies toward the night (opposite the
  sun's bearing). Its near arc passes ~3.4° of arc ahead of the eye and curves away to the limb on
  both sides. There are three folded sheets, the poleward ones fainter and each with its own folds.
  The old chapter-6 aurora bridge (`cosmic-expanse-aurora.js`) is removed.
- **The sheets are surfaces, not a fog.**
  - Each view ray is walked through the shell where the curtains stand (28 steps), and each sheet
    is crossed where its signed distance changes sign.
  - Each crossing is lit by its height: a sharp green foot, a body dying upward, a faint crimson
    top.
  - Its rays run along the oval, so a curtain seen side-on shows them upright, field-aligned.
  - It is lit over the path the ray spends inside a sheet of the given width, so a curtain seen
    edge-on brightens.
  - A faint glow gives the sheets their thickness (the ray just past a fold's silhouette still
    passes through the curtain's edge), and a soft shoulder holds the hue.
  - The aurora also greens the cloud under it.
- **Timing.** It lights at dusk (p 0.731), is whole from 0.745 to 0.761, and is gone by 0.773, as
  the black hole grows.
- **First live pass, and what fixed it.** The near arc ran under the eye, just above the curtain
  tops, so the curtains smeared into screen-tall green streaks: a wall over the lower half of the
  frame, its far arc burning white. Four changes fixed it:
  - the arc moved ahead of the eye (`poleArc` 0.375 → 0.41);
  - each sheet is crossed instead of marched as a volume (16 steps had widened every thin sheet
    over a whole step);
  - the screen-column streaks were dropped;
  - the light gets a lower ceiling (`shoulder` 0.65 → 1.4, `gain` 520 → 170).
- **Cost control.** A ray whose stretch through the shell never comes within the oval's reach of
  its mean radius skips the march. The shell is thin, so the stretch's two ends and its middle
  bound it.

## §4. The planetrise (2026-10-24)

*(Superseded by §10, 2026-12-06: the giant no longer rises. It hangs at one place and fades up
on its own beat, once the view is off the Earth.)*

**What changed.**

- **The geometry.** The Earth's limb always lies below the level line, and the ringed giant's seat
  lies above it (+4–7° through the passage). A giant that never moved could therefore never be
  behind the Earth.
- **Its one move.** Before its rise it hangs at ONE point 27° straight below its seat, as seen from
  the rail at the rise's middle, at the same distance, behind the limb (`planetBelow`).
  - It rises on one arc about that rail point to its seat over p 0.742–0.772
    (`orbitEarthAt().planetRise`, `resolvePlanetRisePlace`).
  - It is turned with the arc (`resolvePlanetRiseTurn`, its pole and its light), so it rises
    looking as it will hang.
  - It moves by progress alone, so an orb close-up never moves it.
  - Then it holds its one place, as Olov asked on 2026-10-20 ("placed in space on 1 place").
- **The summit fade** (p 0.725–0.75) now runs while the giant is behind the Earth, so no fade is
  ever seen.
- **The Earth is in front of it.** Its air rim and the aurora's curtains draw over the rising giant
  (§2's draw order).

**Measured** (the real camera leaning over the Earth, `odyssey-planetrise.test.js`, and the live
drift):

| p | what the player sees |
|---|---|
| 0.725–0.748 | the giant is hidden, its top ≥ 2° below the limb |
| ~0.748 | its top and the tips of its rings come over the edge, behind the aurora's curtains (aurora at full) |
| ~0.760 | its body is clear of the limb |
| 0.772 | it is in its seat, 13° clear |

The emergence takes ~24 s of the live drift; the whole rise ~57 s.

![After: the live drift at p 0.735, 0.745, 0.750, 0.753, 0.756, 0.760, 0.768 and 0.785: sunset on the cloud sea, the aurora at the limb, the giant rising behind its curtains, then the black hole growing as the Earth falls away](images/odyssey-into-space-2026-10-24/ch5-ch6-earth-after.jpg)

**Then (§5).** The Milky Way, the gas and the black hole's light used to arrive on the space gate
(p 0.754–0.773), under the aurora and the planetrise; they now come up after them, one at a time.

**Tests.**

- `odyssey-orbit-earth` (new) pins:
  - the schedule: the Earth arrives and leaves with no step, the limb only dips, the sun sets
    before the boundary, the aurora is lit at dusk and whole after sunset, and the giant rises
    once while the aurora is up;
  - the draw order: before the orb glass, at its backdrop radius while the world shows, in front
    of the far heroes with its disc in depth once it covers;
  - the planet and its depth twin building on WGSL and GLSL with nothing said and no unassigned
    reads.
- `odyssey-planetrise` (new) checks, on the real camera and the real chapter 6:
  - the giant is hidden behind the limb from its reveal to its rise;
  - it comes over the edge while the aurora is at full, and is clear when the rise ends;
  - it is always farther than the Earth's front radius, and every orb seen over the disc nearer.
- `odyssey-ch6-hero-framing`: the giant hangs at one point below the limb, rises on one arc only
  upward, by progress alone, then holds one place and one pole.
- `odyssey-seam-camera-continuity`: the seams' framings carry the Earth's lean.
- The cloud bank's and the aurora bridge's tests went with them.

**Cost.**

- The Earth is one transparent draw (fragment ~27 KB WGSL) plus a depth-only twin while it covers
  the world.
- The aurora's march runs only while it is lit, and only for rays near the oval.
- Gone: the cloud bank's draws and the aurora bridge.

## §5. Deep space, one thing at a time (2026-10-24)

**What the player saw.** On the real camera, the Milky Way (painted into the void dome, so it came
up with the dome), the black hole's light, its debris and the gas all began in the same 0.005 of
progress, p ~0.755–0.760, under the aurora at its height and the rising planet.

**What changed.** `DEEP_SPACE_BEATS` (in `cosmic-expanse.js`), in fractions of chapter 6's span
past the boundary, stages what is in space after the Earth's beats:

| Beat | p | What comes up |
|---|---|---|
| The Milky Way | 0.772–0.788 | the dome's painted cosmos (a new `uGlow` on the dome raises it out of its floor, so the dome still owns the background, near-black, from the boundary) and the far star tier, a share of which is seated in its band |
| The gas | 0.782–0.801 | the nebula field and sprites, and the disk light that paints them |
| The black hole | 0.789–0.822 | its disk, rings and halo (`uReveal`) and its debris, which glittered alone in the dark before |

- The hole's shadow and its lens are there from the boundary, as before: a void at the rail's end
  that bends the stars before it lights.
- It all starts after the aurora is out (0.773) and the planet has risen (0.772), as the Earth
  falls away.
- Between the aurora and the Milky Way the sky is clear and dark: stars, the risen giant and the
  sinking Earth.
- Headless callers (a chapter-local progress) still see the chapter whole.
- Chapter 7 seats the same baked sky with its glow at 1.

**Measured** (the live drift, before and after, from p 0.745):

- Brightness is the same to p 0.756.
- Space then stays darker while it waits: luma ~11–18 against ~17–24 before.
- The two converge by ~0.815.
- No step is added. The largest step in both runs is the same near orb leaving the frame at
  0.769.

![After: the live drift at p 0.767, 0.776, 0.782, 0.792, 0.803 and 0.826: the aurora goes out; a clear dark pause; the Milky Way; then the gas and the black hole's light](images/odyssey-into-space-2026-10-24/ch6-deep-space-after.jpg)

**Tests.** `odyssey-deep-space-beats` (new) pins:

- the beats by progress: whole without a layout, monotone, starting after the aurora and the
  planetrise, each once the one before is under way;
- the real chapter 6 on the game's camera: dark and clear before the Milky Way (the dome opaque,
  its glow 0, no far stars, no gas, the hole unlit, no debris); the Milky Way before the gas, the
  gas before the hole's light; the whole sky up after;
- the dome's glow building on both backends.

## §6. No pop at the seam, the planetrise in the open, the climb taken slowly (2026-10-25)

Olov, with three screenshots: *"From one second to another this white pops up from nowhere, I want
this seamless transition that have no popping, it should feel like one scene drifting from the sky
out in space. And i dont like the reveal of the planet that i marked in red in the attached photo,
we can do better there. And when scrolling with the mouse pad it gets a rapid speed when it goes up
the mountainside, pass the clouds out in space!!"*

Judged on the live game: stations parked at fixed progress and the journey's own drift, from the
scratchpad harness of the 2026-10-25 session (`stations.cjs`, `odyssey-drift.cjs`, `swipe.cjs`).
"Main" below is f0c6f3ff.

### The white that popped up

Two causes:

- **The Earth was laid over the sea twice.** `orbitEarthOver` (the Earth seen on the world's own
  surfaces) took the Earth's colour whole, while its cover (`alpha`) counted how far it had
  arrived (its presence and its front). The backdrop mesh premultiplied both; this did not. So
  while the Earth faded in (presence 0.05 → 1, p 0.693–0.711), the sea showed the Earth's veiled
  colour and most of the air again on top: up to twice the light, a white sheet that swept down
  from the horizon. The colour is now premultiplied by the arrival. Where the Earth has not
  arrived, the surface shows itself (`surfaceAir`), not the air.
- **Below the horizon the air faded late.** The dome below the horizon, and the air the Earth wears
  (`airFor`), faded at the horizon's pace (`uFadeHorizon`, f^1.8). The sea faded with the world
  (`uWorldFade`, f). So where the climb dropped the sea's drawn edge below the horizon, it opened
  onto air far paler than the sea beside it, and the Earth arriving there wore it. Below the
  horizon the air now fades at the sea's pace (`fadeBelowHorizon`); the horizon keeps its own
  pace, a thin bright line. In Act II every fade is 0, so nothing there changes.

Also part of the seam:

- The Earth's disc wears the surface's own colour while veiled, so nothing changes where it comes
  in over the sea.
- The haze lifts nadir-first (`VEIL_NADIR_LEAD`) across `veil` [0.40, 0.29].
- The clouds go into it across [0.38, 0.28].
- It covers the world only once the haze is gone.

![The climb at p 0.694, 0.697 and 0.700. Top: main, the white sheet sweeping down. Bottom: now, one steady sea under a thin horizon line](images/odyssey-into-space-2026-10-25/seam-white-before-after.jpg)

![Now, p 0.704, 0.712, 0.716 and 0.720: the haze thins and the Earth's weather comes up out of it, and stays put while the sunset reaches it](images/odyssey-into-space-2026-10-25/seam-haze-lift-after.jpg)

### The Earth's weather rushed

The Earth's cloud field slid 0.2 cells per unit the eye travelled. Where the Earth takes over from
the sea, that is ~2000× the pace the sea passes under the climbed eye. So its weather rushed past
while the world's cumulus over it stood still, and under a touchpad swipe it blurred.
`ORBIT_EARTH.trackPerUnit` (9e-5) is now the sea's own pace at the seam. The weather's slow drift
of its own is what moves it.

### The planetrise

On main the giant rose straight up behind the rail, with an orb in front of it. At its worst its
rings overlapped the rail by 0.26 and an orb by 0.17 (in ndc heights, at 16:9 or 4:3).

The orb that passes level with the giant's seat (p ~0.77) is the crux: any rise that has ended by
then meets it.

The giant now:

- hangs 38° below its seat (was 27);
- comes up from the lower right (`riseSlant` −45°);
- rises more slowly, across [b − 0.06, b + 0.30] of chapter 6 (was [b − 0.105, b + 0.15]).

So it crests the limb right of the rail at p 0.755 and rises beside the aurora. It is still low
and to the right when that orb goes by. Its rings keep ≥ 0.16 from the rail and from every orb at
16:9 and 4:3. Its seat, and so its framing from p ~0.79 on, is unchanged.

Two schedules move with it:

- The aurora stays up until the giant is clear: out across [b + 0.14, b + 0.24] (was
  [0.06, 0.16]).
- The deep-space beats (§5) wait for the rise to end:

| Beat | Fractions of chapter 6 | p |
|---|---|---|
| The Milky Way | 0.30–0.43 | 0.789–0.804 |
| The gas | 0.38–0.52 | 0.799–0.815 |
| The black hole's light | 0.44–0.68 | 0.806–0.834 |

![p 0.755, 0.760 and 0.765. Top: main, rising behind the rail, an orb in front. Bottom: now, coming up over the limb beside the aurora, right of the rail; the orb passes with a clear gap](images/odyssey-into-space-2026-10-25/planetrise-before-after.jpg)

### The pace of the scroll

Progress is distance along the rail, and the wheel moved it at one rate everywhere. But the climb
changes the picture much faster per unit of progress than anything around it. Measured as the
frame's mean luma change per 0.002 of progress, with a repeated frame's noise taken off:

| Where | Change per 0.002 |
|---|---|
| chapter 5's sky (p 0.40–0.65) | 2–4 |
| the climb, the Earth's arrival and its sunset (p 0.70–0.73) | 7–15 |
| one breath as the nearest cumulus passes (p 0.672) | 9 |

A touchpad swipe reaches the scroll's speed cap easily. On main, a 1500 px swipe from p 0.665
carried the camera to p 0.884, through the Earth, the planetrise and the black hole into chapter
7. It crossed the seam (0.69–0.72) in ~0.25 s.

`odyssey-scroll-pace.js` scales the wheel by a pace that falls where those schedules change the
picture fastest:

- the climb's rate (in the logarithm of the height);
- the lean's rate;
- the sunset over the Earth below (the sun's elevation while the Earth is there and the sun near
  its horizon).

The camera applies it in three places:

- Each wheel step is walked through the pace in 0.002 steps, so a long swipe slows where it
  enters the climb.
- The scroll's glide is capped by the slower of the eye's and the target's pace.
- The camera's own speed cap follows the pace.

The idle drift is far below every cap and is unaffected.

The pace is 0.45 as the clouds sink (p 0.69) and 0.19–0.26 while the Earth arrives and the sun
sets over it. It is back to 1 by p 0.80. With it the climb changes at 1–4 per 0.002, a little
under the sky's pace: it is the journey's climax, taken slowly.

The same 1500 px swipe now:

- from p 0.665: stops at 0.756, and takes ~0.8 s over the seam;
- from the sky at p 0.55: stops at 0.742, where main ran on through all of chapter 6.

Chapter 4's slopes change at 6–17 per 0.002 too, from the orbs passing close and the camera
turning. That is ordinary travel near the ground, and its pace is unchanged.

**Tests:**

- `odyssey-scroll-pace` (new): 1 outside the passage; slowest at the Earth's arrival; never below
  the floor; smooth. The camera's wheel step, its walk into the climb, and its speed cap honour
  it.
- `odyssey-orbit-earth`: the weather passes under the eye at the sea's pace where the one becomes
  the other.
- `odyssey-planetrise`: rises in the open, its rings clear of the rail and every orb at 16:9 and
  4:3. This test fails on main's rise.
- The hero-triad guard in `cosmic-expanse-environment.test.js` holds the giant to the corridor once
  it has risen; before that it is behind the limb, which `odyssey-planetrise` keeps.

## §7. The Earth itself: oceans, continents and better clouds (2026-10-25)

Olov, with a screenshot of the Earth below at the top of the climb: *"When we start to see the
earth above the cloud, can we make it look like the earth with ocean, landmasses and contintents?
And can we improve the clouds?"*

The Earth was an ocean under soft, blurred blobs of cloud: one value-noise field cut at a wide
threshold, no land anywhere. It is now a planet (`ORBIT_EARTH_SURFACE` in
`composition/odyssey-orbit-earth.js`).

### Land

**Continents.** A height field on the sphere (eight octaves of the baked lattice, the broad ones
bent by a warp), cut at `seaLevel`. Open sea is kept round the point beneath the eye
(`homeOcean`, 0.005 rad, twice the world's island), so the world's own sea becomes the Earth's
ocean in place at the seam.

**The layout.** Chosen by ray-casting the game's own views on the CPU (`orbitEarthLandHeight`, the
shader's field read from the same lattice bytes) for thousands of seeds and scales. From 33 km up
the middle of the frame looks only 30–100 km away, so the coast has to be near to be seen in
daylight. By the time the eye is high enough to see whole continents the sun has set.

| View | Land |
|---|---|
| Middle of the frame as the haze lifts | ~40% |
| Its horizon | ~90% |
| From high orbit | ~40% |

As the Earth comes out of the haze the eye looks across the sea to a continent's coast. A test
pins the layout on the real camera.

**By latitude** from a geographic pole off toward the night:

- ice cap and sea ice;
- tundra, then boreal and temperate forest;
- steppe and desert where it is dry;
- rock and snow on the ridges;
- shallows round the coasts.

### Sea and night

- The sun glints on open water.
- On the night side the towns glow along the plains and coasts, under the cloud. They are a
  product of three noises at three scales, each fading to its mean under a pixel, so the light
  peaks into cores and sprawl and never goes flat.

### Clouds

- Weather systems wound round two cyclones, with gentle winding (`1 / (1 + d²)`: a Gaussian wound
  the field into rings round the eye).
- A broad, contrasty cloud fraction: systems with clear sky between.
- Crisp cumulus edges, antialiased by the field's own derivative instead of a wide blur.
- Billowed detail down to ~1 km.
- Thin cloud lets the sea through.
- Lit on the side toward the sun, and casting shadows that fall long at a low sun.
- A veil of cirrus.

![Top: main at p 0.715, 0.721, 0.730, 0.745. Bottom: now, the same stations: a coast and green land across the sea as the haze lifts, the land's silhouettes under the sunset cloud, the towns under the aurora](images/odyssey-into-space-2026-10-25/earth-arrival-before-after.jpg)

![Now, in the playground: from 130 km up in daylight, the globe from high orbit, and the night side under the aurora](images/odyssey-into-space-2026-10-25/earth-views-after.jpg)

### Pitfalls found on the way

**Faint blocks over the sea.** The baked lattice is blended by the texture unit with only ~8 bits
of weight. The warp is the broadest field of all (a cell spans more than a radian), so it moves
in small steps. Every octave sampled through it jumped by the step times its own frequency, and
from just above the clouds the finest drew a grid of faint blocks over the sea. Only the broad
octaves follow the warp now (`LAND_WARPED`); the fine land and cloud detail sample the unwarped
domain. Found by drawing the ground alone at 8× brightness.

**A dark disc straight down.** Looking exactly at the nadir, the limb's closest-approach altitude
turns as a square root, its screen derivative blows up, and the coverage fell to one half there. It
is capped now. The game never looks that far down.

### Cost

Measured in the playground at 1080p with vsync off, on this machine's GPU:

| View | Main | Now |
|---|---|---|
| Daylight Earth | 0.2–0.3 ms | 0.37–0.57 ms |
| Night side with the aurora | 1.55 ms | 1.15 ms |

What keeps it down:

- Fine octaves that are faded to nothing are not sampled. A branch on a distance-coherent value,
  so whole regions skip together.
- The cloud shadow is skipped where the sun is down.
- The towns are skipped where there is no night-side land.

**Tests** (`odyssey-orbit-earth`):

- the CPU lattice reads the texture's bytes, with the same blend and wrap;
- open sea beneath the eye;
- land across the sea on the game's camera as the haze lifts;
- a world of oceans and continents from high orbit.

## §8. One surface, one air, one horizon: the sea becomes the Earth (2026-10-26)

Olov, with five phone screenshots of the climb: *"now the earth surface like transitions in, i
want it to feel smooth and seamless … It should feel natural and not like we reveal the earth
surface."* This replaces the front and the veil of *The seam, reworked* (§2).

### What the player saw

Portrait, p 0.672–0.718 (top row of the image below):

- **A grey slab.** The departure faded the world's sea toward the void colour (46 % by p 0.69,
  70 % by 0.713), so under a blue sky the sea went flat grey-blue.
- **Two horizons.** A pale band at the level and a second one under it, where the drawn sea ended.
- **A reveal.** The Earth then swept in from the horizon down, and at p 0.713–0.718 it came clear
  all at once under the camera's lean.

The cause under all three was that **the world and the Earth stood at different heights.** The
Earth arrived at the schedule's 5.4° dip, about 28 km up, while the world's eye was about 6 km up
(at the world's own scale of 4.9 m per unit). The two could not show the same sea, so one had to
be swapped for the other.

### What changed

- **One altitude.** The Earth now stands at the eye's own height over the sea, as the world sees
  it: the camera's height over the climb's scale, in metres, over the Earth's radius
  (`orbitEarthAt(p, cp, eyeHeight)`, `metresPerUnit`). The schedule's own height takes over only
  across p 0.725–0.745 (`late`), where the two are within ~10 % of each other, and runs on past
  the world. From the boundary on (p 0.7545) the Earth's height is exactly main's schedule.
  The eye is 3.4 km up when the Earth arrives, 9.6 km at p 0.70, 36 km at 0.725 and 143 km at the
  boundary.
- **It is simply there.** It arrives at p 0.632–0.647 (`arriveFrom`, `arriveTo`), before the
  departure has greyed anything, beneath and beyond the world. Nothing sweeps in and nothing lifts
  (`frontSin` and `veil` are inert).
- **The far sea is the Earth.** The world's sea and ground give way to the Earth over 25–80 % of the
  distance to their drawn edge (`meltIntoSky`). That stretch holds still on screen as the eye
  climbs, because both scale with the height. The coasts and the weather out there were always
  there in the haze, and they come clear as the air under the eye thins. The cumulus still go
  into it only once they are small (p 0.710–0.722).
- **The sea stays lit.** While the Earth is there the sea and the ground take no departure fade
  (`toOutputSurface`). The fade darkens the sky over the eye, not the ground below it.
- **One air** (`earthAirFor`). The Earth is hazed by the world's own atmosphere: the same
  exponential column (`AERIAL_SCALE_HEIGHT`, at the colour script's density) that the world's sea
  is hazed by, crossed at `1 / mu`. Its colour is the sky's, at the same angle mirrored about the
  limb: pale at the limb, deep blue looking straight down. The world's own sea under the eye takes
  the same mirrored colour, so the two hazes are one haze where the sea gives way. The world's
  clouds, as they go into the Earth, wear it too. The Earth's own air takes over above ~6–20 km.
- **One horizon** (*THE HORIZON IS THE LIMB*). Climbing, the Earth's limb sinks under the level.
  The sky dome's pale horizon band stayed at the level, a few degrees above the limb, with a strip
  of darker sky between them. While the Earth is there, the dome measures its gradient and its
  departure pace from the limb (`limbUp`). The Earth hands its limb's depression to the world as
  `ORBIT_EARTH_SEAM.limbSin`, eased in with its presence, so with no Earth the dome is exactly the
  old one.
- **The rim waits for the stratosphere.** The Earth's glowing rim comes up only from ~14–41 km
  (`rimFrom`). From a few kilometres the air at the horizon is haze, not a glowing edge.
- **The backdrop sits behind everything the world draws** (radius 8800, inside the far plane of
  9000). It shows only past the world's drawn edge.

### Measured

The frame-to-frame difference (mean luma change, 0–255) over p 0.630–0.735, every 0.0025,
portrait:

- **No step from the Earth anywhere.** The largest changes before 0.71 are a locked orb passing
  the camera and near clouds moving (14–22). From 0.7125 to 0.735 the sunset darkens the day side
  (21–28 per step).
- **Same sweep with and without the limb horizon.** Every pair is within ±2.5 of the other.

Also checked: landscape 1280 × 720 and the Low tier, through deep space to p 0.79 (the aurora,
the planetrise, the galaxy). Deep space is unchanged from main, since from the boundary on the
Earth's height is the schedule's.

![Top: main at p 0.672, 0.684, 0.692, 0.698, 0.703, 0.708, 0.713, 0.718 (portrait). Bottom: now, the same stations: the sea stays blue, the curve and the weather come up out of the haze, no grey slab and no reveal](images/odyssey-into-space-2026-10-26/sky-to-earth-before-after.jpg)

![Now, landscape: p 0.650, 0.680, 0.695, 0.705, 0.7125, 0.720, 0.735, 0.760, 0.790](images/odyssey-into-space-2026-10-26/sky-to-space-landscape.jpg)

### How the band was found

The hide-one-layer captures at p 0.7125 settled it. Hiding the world's cloud deck left the band
in place; hiding the sky dome took it away; hiding the Earth's backdrop left it floating over
nothing. So the band was the dome's own horizon.

### Cost

The world's sea and ground evaluate the Earth's look in a uniform branch while the Earth is
there. That now starts at p 0.632, where it used to start at 0.690. It can't be branched per
fragment, because the look takes screen derivatives (`fwidth`), which WGSL allows only in uniform
control flow. Not measured in the game. By §7's playground figure (0.37–0.57 ms for a full 1080p
frame of daylight Earth), the estimate is a few tenths of a millisecond over that stretch. The
rest of Act II pays nothing.

### Tests

`odyssey-orbit-earth`:

- the Earth is whole before the departure greys anything;
- it is never revealed: no front, no veil;
- it stands at the eye's own height on the game's camera, and joins its schedule with no step
  through the whole time it is on screen;
- its limb sits at its own dip, and it hands the world that depression (0 with no Earth);
- it builds on WGSL and GLSL under the world's atmosphere.

## §9. The planetrise from behind the Earth (2026-10-31)

Olov, on the ringed giant's rise: *"it feels like it is to close the earth and like hiding some of
the aurora, we need to make this better implemented and more visually stunning and perfect when
this planet appear."*

**Why it looked near.** The giant rose from below the limb, but it was DRAWN after the Earth:
- The Earth's backdrop (renderOrder -0.5) writes no depth. Only its disc's twin does, and only
  where the solid planet is.
- The giant's body, rings and air drew at 1-3. They painted over the Earth's air above the limb
  and over the aurora, and were cut only where the solid disc began, ~45 px under the visible
  limb.
- So the giant sat in front of the Earth's edge and on top of the curtains.

**What changed:**
- **Draw order** (`GIANT_DRAW_ORDER`, `CH6_STAR_DRAW_ORDER`): the stars first (-0.95; they are
  additive, so nothing else changes), then the giant (-0.8 body, -0.75 rings, -0.7 air), then the
  Earth (-0.5). The Earth's disc covers the giant, its rim veils it a little, and its aurora's
  light lies over it. As a bonus, no star shows through the rings any more (one did, over the B
  ring).
- **Through the Earth's air** (`orbitEarthTransmittance`, `ORBIT_EARTH_TRANSMIT`): anything far
  seen just over the limb is seen through the Earth's atmosphere, as the Moon is from orbit. The
  ray's closest approach to the surface (the same one the Earth's rim is drawn from) sets an
  optical depth that falls off over 0.0035 Earth radii, red passing most. Before it rises, the
  giant's top shows only as a faint warm glow on the limb. It comes up dark and deep red at the
  edge, warms, and clears within ~3-4° of the limb. Body, rings and air all wear it.
- The rise itself (riseDeg, riseSlant, the window) is unchanged. It was already searched to stay
  clear of the rail and the orbs.

The planetrise test now also pins the draw order (stars < body < rings < air < the Earth).

![Before (left) and after (right) at p 0.760, 0.766 and 0.772: the giant comes up from behind the limb, the aurora in front of it](images/odyssey-into-space-2026-10-31/planetrise-behind-earth.jpg)

![The rings at p 0.785, before (left: a star drawn over the ring) and after](images/odyssey-into-space-2026-10-31/rings-over-stars.jpg)

## §10. The giant never moves: no planetrise, its own beat (2026-12-06)

Olov, from the live game (chapter 6, the orb map): *"i dont want this planet to like drift in like
it does, we need to do this smarter when we travelling out to space."*

**Why it drifted.** Since §4 the giant rose by scroll progress on a 38° arc, from a point behind
the limb to its seat (`riseDeg`, `riseSlant`, the `rise` window). On the real camera it slid from
ndc (0.52, -0.87) to (0.15, -0.17), 21° up against the stars, while the camera turned only a few
degrees. The stars stood still and the planet moved through them.

**The planetrise without moving, tried and dropped.** A real planetrise needs no motion: the
planet hangs still and the limb sinks under it as the eye climbs. That needs the giant at least
20° below the level (the limb is at -9.6° at p 0.745 and the giant must be behind it while it
fades up). It was built and it worked: the rings came up over the edge first, then the body, at
one place. But the run into the hole (orbs 45-48) looks ~12° up, with the hole in the middle, so
its frame ends ~21° below the level and the giant left the frame of the three heroes. Olov: *"Now
the hero frame with the galaxy, black hole and the gas giant does not work, we only see the galaxy
and the black hole, not the gas giant."* Given the choice, he kept the frame and gave up the rise.

**What changed:**
- **One place, from the first frame.** The giant hangs at its seat, the place solved on 2026-10-20
  for the lower right of the frame on the run into the hole (`PLANET_WORLD_SEAT`, unchanged). It
  is posed once (`resolvePlanetSeat`): one place, one pole, one size. The arc and its machinery
  are gone: `rise`, `riseDeg`, `riseSlant`, `orbitEarthAt().planetRise`, `resolvePlanetRiseTurn`,
  `resolvePlanetRisePlace`, and the hero places `planetBelow`, `planetRiseCentre` and
  `planetRiseAxis`.
- **Its own beat** (`DEEP_SPACE_BEATS.giant`, [0.23, 0.30] of the Space span). While the view
  leans over the Earth (to ~p 0.776), the seat lies in the middle of the frame, behind the rail and
  its orbs. Faded up there after dark, as it was before the arc, it would stand behind them; the
  rings overlapped the rail by 0.24 ndc heights. So it fades up once the view has lifted clear and
  the aurora is out:
  - none at the L38 park (p 0.7808);
  - it fades in on the glide to L39, whose view is the giant's own;
  - it is whole at the L39 park (p 0.7899);
  - then the Milky Way (0.30), the gas, the hole's light.

  Each hero has its own stretch now: the Earth and the aurora at orbs 35-38, the giant at 39,
  the galaxy at 40-41, the hole from 42. Headless callers still see it by the summit window.
- Everything else is main's: the lean, the aurora, the Milky Way, the orb views
  (`CHAPTER_6_SHOTS`; retired 2026-12-07 for one held frame, §15) and the close-ups. The close-ups of orbs 37 and 38 now show the orb, the
  Earth with its aurora and the galaxy, with no giant yet. Orb 35's close-up no longer has a ring
  tip at its bottom edge.

**Measured** (tests/unit/odyssey-planetrise.test.js, now the giant's reveal):
- invisible at the L38 park, whole at L39's;
- one place from the summit to the end of the chapter;
- wholly above the Earth's edge whenever it shows;
- while it fades, its rings stay clear of the rail and of every orb at 16:9 and 4:3;
- the draw order of §9 still holds.

odyssey-ch6-hero-framing.test.js:
- holds it to one place, with any orb eye, moving against the sky only by parallax;
- keeps all three heroes in the frame on the run into the hole, as before.

odyssey-deep-space-beats.test.js puts the giant's beat first, after the aurora.

![Top: main, the giant rising from the Earth's edge and climbing up through the stars. Bottom: now, the same stations (p 0.762, 0.774, 0.780, 0.786, 0.792, 0.800): the Earth and its aurora alone, then the giant fading up at its one place (0.780-0.786), and from there the frame as on main](images/odyssey-into-space-2026-12-06/giant-one-place-before-after.jpg)

![Now, the run into the hole (p 0.836, 0.844, 0.853): the galaxy upper left, the black hole, the giant lower right](images/odyssey-into-space-2026-12-06/giant-hero-frame.jpg)

## §11. Nothing pops up: the giant, the galaxy and the hole arrive (2026-12-06)

Olov, from the live game: *"I love the placements of these but it feels like they just pop up in
front of the eyes from nowhere, can we do this in a smarter way without drifting?"*

**Why they popped.** Measured in the real game, on a click from orb 38 to orb 39:

- An orb chosen in its own chapter moves the rail's progress in **one frame**. The eye then glides
  to the close-up for about 1.4 s.
- Each hero's reveal was a function of that progress, so it went from nothing to whole in that
  one frame, in the middle of the screen.
- Any partial state was the whole picture at part strength: a see-through copy with stars
  showing through it.
- All three seats are in the frame from the first moment of space (the giant at centre behind the
  rail, the galaxy upper left, the hole upper centre), so no turn of the camera could bring them
  in. Moving them was ruled out in §10.

So the places stay and the arrivals change. Each hero now has a cause for appearing where it
stands, and each arrival takes seconds.

### The arrivals play out in time

`DEEP_SPACE_BEATS` are now targets. What is shown follows them no faster than `DEEP_SPACE_PACE`
(`followDeepSpaceBeats`):

| Beat | Nothing to whole | Whole to nothing |
|---|---|---|
| galaxy | 6 s | 2.5 s |
| giant | 7 s | 2.5 s |
| Milky Way, gas | 6 s | 2.5 s |
| hole | 8 s | 3 s |

- **A move to an orb** (a click or a key in the same chapter) jumps the progress. The arrivals
  then play out while the eye glides and settles. After a move over several orbs they also queue:
  each waits until the one before is 40 % out (`DEEP_SPACE_LEAD`).
- **The drift, a scroll, a ride between chapters** move the progress continuously. Each beat keeps
  its pace and none waits for another. On the idle drift the targets are slower than the pace, so
  the picture follows the beats as they are laid out.
- **A place opened settled is shown whole**, with nothing playing: the map opening on an orb
  (`settleAt`), a capture harness parking the rail camera, headless callers and tests.
- The camera controller counts its jumps and its settled openings (`teleportCount`,
  `settleCount`); the board hands them to the chapter with `inCloseUp`
  (`readDeepSpaceMove`). A capture that cuts to an orb's close-up asks for a settled frame with
  `camera.userData.settleDeepSpace = true`, and can hold any beat at a value with
  `camera.userData.deepSpaceHold = { giant: 0.4 }`.

**The galaxy has its own beat** (`DEEP_SPACE_BEATS.galaxy`, [0.20, 0.226]): the move from the L37
park to the L38 park, where the aurora goes out. It rode the camera's height before, so each
close-up showed it at a different strength.

### The giant comes out of the Earth's shadow

`odyssey-giant-eclipse.js`. Orb 38 is "Blood Moon"; the giant's arrival on the move to orb 39
rhymes with it.

| `giantOut` | What is seen |
|---|---|
| 0 – 0.08 | It becomes a solid body while still black. Only the stars behind it go out. |
| 0.05 – 0.24 | Found: a deep copper globe with an indigo night rim, the rings a faint copper thread, lightning on the dark face. |
| 0.25 – 1 | The shadow slides off it, withdrawing toward the Earth. The limb farthest from the Earth lights first through an ember-to-gold edge; the front ring arc leaves the copper last. |
| 1 | Every shadow term is exactly 1: today's picture. |

One soft, slightly curved edge in the giant's own space crosses rings, globe, air and moons alike.
Nothing is seen through the giant at any stage.

### The galaxy and the Milky Way: the eyes open

`odyssey-eyes-open.js`. As the aurora dies the eye adapts, and the faint things come out brightest
first.

| `galaxyOut` | What is seen |
|---|---|
| 0 – 0.15 | The core alone, a faint point. |
| 0.05 – 0.35 | The bulge blooms. The galaxy's brightest suns come out one by one across the whole disc, so its size is known early. |
| 0.3 – 0.9 | The disc's light comes up together, from the bar to the rim. |
| 0.45 – 1 | The rim, the dust shade and the many faint suns. The nova only from 0.9. |

A first version opened the arms outward on a front. On film it read as a small galaxy swelling
into a big one, so it was replaced: the suns mark the full size first and the light fills in.

The Milky Way band comes up with its core clouds leading and its faint reaches last
(`VOID_SKY_ARRIVAL`). The far stars come out brightest first, a few and then many
(`FAR_STARS_ARRIVAL`). Chapter 7 seats the same dome and builds none of this.

### The hole was there all along

`odyssey-great-hole-life.js` (`greatHoleArrivalAt`), `odyssey-great-hole-lens.tsl.js` (option
`arrival`; chapter 7's hole is unchanged).

| Driven by | What is seen |
|---|---|
| the giant's beat | The shadow opens to its full size, unlit, black on black. Never on the aurora. |
| the Milky Way's beat | Found: a round absence in the band with a pale hairline ring of bent starlight. |
| the hole's beat, 0 – 0.1 | The hairline turns to flame. |
| 0.2 – 0.37 (orb 42) | An ember arc lifts off; a ring of fire with a gold inner band. |
| 0.61 (orb 43), 0.83 (orb 44) | The fire runs outward through the disk: wings, then nearly whole. |
| 1 (orb 45 on) | Today's picture exactly. |

Before, the whole picture faded in see-through round a shadow that grew out of a point.

- **The wake** (heat, gain, corona, life) follows in time too (`followGreatHoleWake`).
- **The hole glides with the eye.** It rides the path and grows by progress, so on a move its
  place stepped about a degree and its size up to 9 % in one frame. It now glides there with the
  eye. (It first rode there by a progress that lagged the rail's; §12 replaced that the same day
  with a straight glide, and carried the hole across the 6→7 seam.)

### Measured

Every click from orb 37 to orb 45, filmed in the real game in one session:

- no beat changes by more than 0.009 in any one frame (before: 0 to 1 in one frame);
- the hole's scale never steps by more than 0.017 in a frame (before: the whole step, up to 0.45).

At value 1 each hero is today's picture, so the run into the hole (orbs 45-48) is unchanged.

### Tests

- `odyssey-deep-space-beats.test.js`: the pace, the queue after a move and none on a ride, the
  settled openings, the hold, the galaxy's beat, the hole's glide (no step in its size or place on
  the move from L43 to L44).
- `odyssey-giant-eclipse.test.js`, `odyssey-eyes-open.test.js`, `odyssey-great-hole-life.test.js`:
  each arrival's stages as pure functions, value 1 as today's inputs, both backends.

### Left as it is

- ~~Going from orb 44 or earlier straight to orb 47 or later shows chapter 7's hole whole at once
  (the 6 to 7 hand-over).~~ This was the pop Olov saw next: fixed in §12.
- At orbs 40-42 the hole stands half behind the next orb on the rail, as before.

![Top: before, the giant at 25, 50 and 75 %: a see-through copy. Bottom: now, the same move: found in the dark, then the Earth's shadow slides off it](images/odyssey-into-space-2026-12-06/arrival-giant.jpg)

![Top: before, the galaxy fading as a whole. Bottom: now: the core, the suns that mark its size, then its light](images/odyssey-into-space-2026-12-06/arrival-galaxy.jpg)

![Top: before, the hole growing out of a point, see-through. Bottom: now: found by the Milky Way's light, then on fire from the inside out](images/odyssey-into-space-2026-12-06/arrival-hole.jpg)

## §12. One hole across two chapters: it grows without a jump (2026-12-06)

Olov, after playing §11 on the live game: *"Looks good, but the black hole doesn't grow and
appear smoothly, there is like a pop from one shape to the final shape. I want the black hole to
grow smoothly in the animation, no sudden jumps from one shape to another."*

**The audit.** Every move between orbs 37 and 49 was filmed in the real game, and what is drawn of
the hole was logged on every frame: which chapter draws it, its place on screen, its size, and
how far out its fire has run. Four separate jumps were found.

| What jumped | Where | Measured, in one frame |
|---|---|---|
| The hole itself | A move to orb 47 or 48 from an earlier orb | From orb 43 to 47: the fire's front 7.4 to 14.2 radii, the hole 18 % larger, 7 % of the frame's height away |
| The hole's place | A move back over several orbs | From orb 48 to 44 it swung across the sky over half a second: 8.9° of hole to 11.2° and down to 4.5° |
| The eye | Every move to an orb | The eye lost its breathing offset (0.5 u): the view swung 3°, the giant stepped 3 % of the frame's width |
| The eye's roll | Some moves to an orb | The up vector snapped to the new orb's: a roll of 1.5° |

### Why the hole jumped

The black hole is two objects. Chapter 6 draws its omen until the rail reaches the 6→7 seam
(progress 0.8487, between orbs 46 and 47), and chapter 7 draws the great hole from there. They
swap in one frame. On the slow rail the two were solved to coincide at the swap.

- A move to an orb jumps the rail in one frame (§11), so a move to orb 47 or 48 made the swap
  wherever the omen happened to stand.
- Chapter 7's hole was always whole. §11 made the omen catch fire in time, so the swap put a
  finished hole in place of one still catching.
- Chapter 7's hole stood at once at its own place and size for the new orb.

§11 listed this as left alone. It was the pop.

### One record of the hole

`odyssey-great-hole-handover.js`. What is shown of the hole is one record that both chapters read
and write.

- **How far it has arrived.** Chapter 6 follows the three beats of `greatHoleArrivalAt` in time
  and shows them (`showGreatHoleBeats`). Chapter 7's lens is now built with `arrival` too and
  draws the same beats (`greatHoleBeatsShown`): the shadow's share, the hairline of starlight,
  the ring catching, the front of the fire. The fire runs on outward on whichever is drawn.
  Whole, chapter 7's lens is exactly the lens it was.
- **Where it stood and how large.** The chapter drawing the hole writes its shadow's place and
  radius (`showGreatHolePlace`). A chapter that takes the hole over, and a chapter whose hole a
  move has just thrown across the sky, starts from there (`greatHolePlaceShown`) and glides to
  its own place.
- A record is good for the frame it was written on and the next. Where nobody showed the hole,
  where the journey is shown settled, and without a journey's camera, the hole is whole at its
  own place, as before.

### The glide is a straight line

§11 moved the omen by a progress that lagged the rail's. Along a bending rail that swings the
hole's seat round, and from outside the rail (where the gliding eye is) the hole swept across the
sky. A glide now goes straight through the world from where the hole was shown to where it
belongs, and its size from one to the other by ratio (`startGreatHoleGlide`). It takes the eye's
own glide (`camera.userData.glideSeconds`, which the board publishes) and eases as the eye does,
so the hole is at its place when the view comes to rest. `resolveOmenRideLag` is gone.

### The eye starts a glide without a jolt

`OdysseyCameraController.js`. Both were on every chapter's orbs, not only in space.

- **The breath lets go** (`_releaseBreath`, `BREATH_RELEASE_SECONDS` 0.6 s). The breathing offset
  stopped on the frame a glide began. It is now let go over 0.6 s, eased at both ends.
- **The up comes round** (`_glideFollowUp`). A jump of the rail in a close-up took the new
  place's up at once (2026-11-25, for cuts). With a glide it now comes round over the glide; a cut
  still takes it at once.

### The mouth

A chapter skipped from the mountain crosses all of space in under a second, and nothing has time
to arrive. The plunge's window is drawn on the hole's shadow, so the shadow must be open by the
mouth: past the last orb it is drawn open over at least `OMEN_MOUTH_OPEN_SECONDS` (0.4 s). The
hole's light is not hurried. A hole that had not caught fire is dived into dark, and goes on
catching fire when the eye comes back out.

### Measured

Filmed in the real game at 30 frames a second: every click from orb 37 to 48, the moves across
the swap (43→47, 47→48, 48→46, 48→44), the long moves (38→46, 38→47), the dive (47→49→48) and a
chapter skipped from orb 34 into the hole. The largest change between two frames:

| | Before | Now |
|---|---|---|
| The fire's front, on the move 43→47 | 6.8 radii, on the frame of the click | 0.13 radii, in the middle of its run |
| The hole's size, same move | 1.21° (18 %), on the frame of the click | 0.06°, in the middle of the glide |
| The hole's place on the frame of a click | up to 17 % of a half-screen | under 0.3 % |
| The eye on the frame of a click (the giant's place) | 5.5 % of a half-screen | under 0.6 % |
| The hole's size on the move 48→44 | 8.9° to 11.2° to 4.5° in half a second | one way, 8.9° down to 7.0° |

No change is at a click or at the swap any more. Moving back, the fire goes out at its own pace
(3 s from whole to nothing): 0.27 radii a frame at most. WebGPU and the WebGL2 fallback give the
same numbers; the console is clean on both.

### Tests

- `odyssey-great-hole-handover.test.js`: the record, the move reading, the glide; and on the two
  real chapters with the game's camera: the moves 43→47, 48→46, 47→48 and 38→47 (the hole still
  in the dark), a settled opening, a headless caller, and a ride into the mouth.
- `odyssey-deep-space-beats.test.js`: the glide on chapter 6 (no step on the move 43→44, a
  straight line on the move 46→40, the eye's own time, a second move picked up mid-glide).
- `OdysseyCameraController.glide-start.test.js`: the breath lets go, a stale offset is never put
  back, the up comes round and a cut takes it at once.

### Left as it is

- Leaving a close-up for a ride (orb 47 to 49), chapter 7's hole swings from the close-up's seat
  to the rail's with its fastest step first (the board's `closeUp` ease). It is quick, not a jump.
- On a chapter skip into the hole the wake (its heat and brightness) is still drawn up to full
  over the last stretch before the mouth in a few frames. With the fire not yet out, only the
  ring shows it.
- The picture behind the hole on a move past the seam: chapter 7's sky fades in by the rail's
  progress, as every seam's does.

![Top: before, the move from orb 43 to orb 47: the frame before the click, and the next one. Bottom: now, the same two frames and the glide after them](images/odyssey-into-space-2026-12-06/hole-handover-before-after.jpg)

## §13. The hole holds still on the drift toward it (2026-12-07)

Olov, after the look-around fix: "the black hole still moves around a bit while we drift towards
it, and it also have som kind of small reshape at one certain point, like something locks and it
shanges the shape and alignment a little. that is not smooth."

The "one certain point" was the 6→7 swap (p 0.8487, between orbs 46 and 47): chapter 7's hole
took over with three things of its own that chapter 6's omen did not share.

- **The disk's tilt.** Chapter 7's hole turned slowly about the view axis by the clock (up to
  3.4°); the omen never did. In the frame of the swap the disk turned by however far the clock had
  got: 1.1° half a minute into a session. The turn is gone (`poseGreatHole`).
- **The gas.** Each lens ran its own phase for the disk's flow, advanced only while it drew, so the
  whole pattern of the gas changed in that frame. The phase now runs on the hole's one clock, with
  its life (`diskTurns`, odyssey-great-hole-lens.tsl.js), and a lens takes that clock over on the
  frame after the other stops drawing (it waited 150 ms).
- **The bend of the sky.** The omen bends the stars round itself (OMEN_LENS, 0.45 over a reach of
  0.6), and the board stops reading its target at the swap. Chapter 7's target carried no
  strength, and the post's chapter-7 lens rises with the director's chapter-7 weight, which is nil
  at the seam's start: the bend fell to nothing within half a second, then grew back across the
  seam. Chapter 7's target now carries the omen's lens to chapter 7's start, where its own has come
  up to it (`greatHoleLensCarry`).

"Moves around a bit": the hole is seated on the camera's aim, and that aim swayed with the
breathing (the eye moves half a unit while looking at a point thirty-odd units ahead) and rolled
with it. The hole swayed against the stars and the giant every four to five seconds while
everything else far away held still. The aim it is seated on now leaves the breathing's sway and
roll out (`getAimCamera`), as it leaves the look around out: the breathing moves the view over the
hole and the stars alike.

### Measured

The real game, idle drift from orb 46 to the mouth, pointer at 62 % of the width:

| | Before | Now |
|---|---|---|
| The disk's tilt at the swap | 1.145° in one frame | 0.001° |
| The hole (crop) between the two frames of the swap | mean change 25.4 (neighbours 3–7), luma 104 → 88 | 3.4 (neighbours 3.1–3.4), 99.4 → 99.3 |
| The hole's brightness over the second after the swap | 88 → 80 | 99.3 → 98.7 |
| The post lens after the swap | 0.45 → 0.00 in 0.5 s | 0.45 held |
| The hole's sway against the stars, across (rms, orbs 46–47 / 47–48 / 48–mouth) | 0.078° / 0.067° / 0.033° | 0.011° / 0.020° / 0.007° |
| The same, up and down | 0.040° / 0.043° / 0.040° | 0.019° / 0.048° / 0.022° |

### Tests

`odyssey-hole-look-around.test.js`: the aim leaves the breathing out; neither disk turns by the
clock at the swap; the gas hands over in phase on the next frame; the post lens holds through the
swap into chapter 7's own.

(The sway is what is left once a smooth curve is taken out of each stretch. From orb 47 to 48 the
rail's own turn bends more than that curve follows, so up and down shows no gain there.)

### Left as it is

- The hole still turns slowly against the stars as the rail's aim turns: 2.2° down from orb 47 to
  48 and 4.3° from 48 to the mouth, smoothly. It is seated on the rail's aim so that the rail runs
  into its middle; holding it still against the stars would take the rail's end off it. (Superseded the
  same day: the owner chose the hole that holds still, §14.)

## §14. The hole hangs in one place (2026-12-07)

**Adopted the same day.** Olov, after the trial: "I like this hanging". It is the default;
`?odysseyHoleHangs=0` shows the path-locked hole it replaced.

Olov: "the black hole still moves around a bit and not feel as stable as the galaxy and the gas
giant." What is left after §13 is the hole's design. Chapter 6's omen rides the path (owner
2026-10-19 and 10-22) and chapter 7's hole is held on the rail's aim, so the hole goes wherever the
rail's end goes. The rail's end is a near point: the eye rides above the rail and the rail bends,
so its direction swings ~13° across the sky between orb 40 and the mouth. The galaxy is a fixed
direction and the giant one point in the world. No far hole can both hold still against the stars
and keep the rail's end in its middle.

`odyssey-great-hole-place.js` hangs the hole at ONE world point,
`GREAT_HOLE_WORLD_SEAT`. That point is solved in the real game from the camera lock at orb 48, where
the run-in begins, so the dive starts exactly as before. Only the direction is new: the distance
and the size on screen are each chapter's own as before. Across the run-in (orb 48 to the mouth) it
eases onto the camera lock, and from the mouth on it is the lock.

### Measured (real game, idle drift, pointer centred)

| The hole against the stars, per trip | Path-locked | Hanging | The giant |
|---|---|---|---|
| 44 → 45 | 0.95° | 0.09° | 0.21° |
| 45 → 46 | 3.65° | 0.37° | 1.01° |
| 46 → 47 | 0.94° | 0.27° | 1.03° |
| 47 → 48 | 2.85° | 0.23° | 1.03° |
| 37 → 38 (probe) | 10.0° | 0.46° | 0.72° |

At orb 48 the two holes are on the same spot of the screen (−0.317, −0.021 against −0.317, −0.024),
the swap at the seam is still invisible (0.001°), and the dive is unchanged.

### What it costs

The rail's end leaves the middle. In shadow radii from the centre it is 1.0–1.7 from orb 36 to 43
(beside the hole), 0.9 at orb 44 (its rim), 0.6 at 45, and inside from orb 46 (0.33, 0.12, 0.24).
Path-locked it was 0.1–0.3 all chapter.

### The twist at the swap (found on the trial, fixed)

Olov on the trial: "now we have a short twist of the black hole at one point of time." The hanging
seat levelled the hole on the up of whichever seat camera the chapter handed it. Chapter 6 hands in
the aim camera, which carries the rail's up. Chapter 7 hands in its close-up camera whenever the
board's close-up weight is above zero, and that camera is set by its quaternion alone and keeps a
default up. The weight eases toward zero and never reaches it, so after any orb's close-up chapter 7
used that camera for good, and at the 6→7 swap the hole's level jumped from the rail's up to world
up.

| Real game, after an orb's close-up | Before | After |
|---|---|---|
| The disk's turn in the swap frame | 4.13° | 0.0007° |
| The hole's place in the same frame | 0.001° | 0.0007° |

The seat is now levelled on the render camera's up, which both chapters see
(`resolveGreatHoleHangingSeat`'s `up`). A drive that never opened a close-up did not show the
twist, which is why the trial's first measurements missed it. Hanging also shortens the first-frame
step of a move to orb 48: 2.8° path-locked, 0.21° hanging.

### Tests

`odyssey-hole-hangs.test.js` pins the hanging hole: one direction from orb 36 to orb 48, the size
it had, the swap, the disk level across the swap after a close-up, and the lock from the mouth on.
`odyssey-ch6-hero-framing.test.js` pins the chapter 6 framing both ways: the hanging hole (toward
its place from the rail and from an orb's eye, parallax only, the rail's end under two radii off,
on the shadow from orb 44 and in the middle from orb 46), and the old path-locked checks under
`setGreatHoleHangs(false)`.

## §15. The hero frame, aligned: one frame from orb 39 into the hole (2026-12-07)

Olov: "the pieces are in place, and now we need to align them. The placement of every element
must be perfect. Start with the hero shot ... Then follow the path into space and into the black
hole, and make every view along the way hold up just as well: nothing pops in, jumps or drifts out
of place. The camera matters as much as the placements: it should move smoothly along the path and
always frame the key elements well, with the black hole held steady as we approach it."

### What was wrong

The three heroes each hang at one place (§10, §14), but the frame did not. The follow aim rode the
rail's look-ahead, the rail bends, and each orb had a pan of its own (`CHAPTER_6_SHOTS`, "one hero
at a time", 2026-11-02). Between orbs 39 and 44 the hole crossed half the window and back, the
giant left the frame, and the galaxy came in from outside it. The seats had been solved for other
views, so even from orb 45, where the frame did hold, the giant's rings ran off the right and the
bottom of the window, its body lay half under the level card, and the galaxy's arm was on the left
edge.

### One frame

- **The aim** (`CHAPTER_6_HERO_AIM` in `OdysseyCameraController.js`). From 0.17 to 0.305 of the
  chapter (between orbs 37 and 38, to orb 39) the follow aim turns off the rail onto the one view
  that holds the hole on its lock's spot of the frame, and stays on it to orb 48. It is applied
  last in `computeFollowFrame`, after the lean off the Earth, so nothing turns it again. The turn
  runs with the lift off the Earth (`ORBIT_EARTH_SCHEDULE.leanOut` 0.38). Across the run-in it
  lets go onto the rail's end with the hole, where the two views already agree.
- **No pans.** `CHAPTER_6_SHOTS` is gone; `resolveChapterFramingForProgress(6, t)` is zero for the
  whole chapter. This replaces the per-orb views of 2026-11-02. Each orb's own hero is its
  close-up's now.
- **The seats, solved on that frame** in the real game at orb 46 (1464x958): the galaxy upper
  left, the hole in the middle, the giant lower right, on one diagonal through the hole.
  `PLANET_WORLD_SEAT` is 979.7 / −439.2 / 688.1 with radius 140 (it was 655.3 / −277.5 / 490.7,
  radius 133): half as far again from the eye, so it slides 0.05 of the frame over orbs 42 to 48
  where it slid 0.08, and reads 6.0° at orb 39 and 6.7° at orb 48 (it read ~9°).
  `GALAXY_SKY_SEAT` is (0.9482, 0.0268, −0.3165) at 9.5° (it was (0.88, −0.02, −0.44) at 10°).
- **The giant's light** (`PLANET_WORLD_SEAT.lightDepth` 0.675). The giant now stands behind the
  hole, and lit along the true line from the hole it showed a flat full disc with white rings. Its
  light is reckoned from 0.675 of the way out to it: from the hole's side of the frame and a little
  behind, a terminator down the body and the ring's shadow across it, as before.
- **The giant in front of the hole's light** (`PLANET_WORLD_SEAT.frontOfHole` 0.78,
  `resolveGiantDrawDepth`). The hole is drawn 900 u from the eye and its lens lies over whatever
  is drawn behind its light. At the new seat (~1180 u) the growing disk veiled the giant from
  p 0.867, and its fall into the hole (`GIANT_BLACK_HOLE_INFALL`) played unseen. Every part of the
  giant is now rasterised no further off than 0.78 of the hole's light on its own line of sight:
  the same place and size on screen, a nearer depth (`uDepthScale`, one `vertexNode` on the
  surface, rings, air and moons; `positionWorld` and `normalWorld` are untouched, so light and
  shadow do not change). 0.78 is where the fall ends, so the two meet without a step. It comes
  forward between 0.55 and 0.70 of the chapter, where nothing lies between the two depths.
- **The close-ups** (`CH6_CLOSE_UPS`). Re-keyed to the new seats and to the free frame beside the
  level card: the giant holds one place beside the orb (orbs 37–40), the galaxy stands 25° out
  (41–42), and the hole's orbs begin at orb 43, always to the orb's right (`side: 1`).

### Measured (real game, 1464x958, no card; ndc)

| p | Hole before | Hole now | Giant before | Giant now | Galaxy before | Galaxy now |
|---|---|---|---|---|---|---|
| 0.790 (orb 39) | −0.35, 0.24 | 0.00, −0.03 | 0.16, −0.24 | 0.43, −0.45 | −1.42, 1.02 | −0.43, 0.41 |
| 0.800 (orb 40) | 0.20, −0.34 | 0.00, −0.03 | 0.89, −0.86 | 0.45, −0.47 | −0.49, 0.05 | −0.45, 0.43 |
| 0.810 | 0.52, −0.50 | 0.01, −0.03 | 1.59, −1.14 | 0.46, −0.48 | −0.18, −0.19 | −0.45, 0.44 |
| 0.825 (orb 44) | 0.10, −0.35 | 0.01, −0.03 | 0.71, −0.85 | 0.47, −0.49 | −0.51, 0.04 | −0.45, 0.46 |
| 0.845 (orb 46) | −0.01, −0.07 | 0.00, −0.03 | 0.55, −0.54 | 0.49, −0.49 | −0.67, 0.38 | −0.47, 0.46 |
| 0.860 (orb 48) | 0.00, −0.04 | 0.00, −0.03 | 0.60, −0.54 | 0.51, −0.50 | −0.67, 0.41 | −0.48, 0.47 |

- The hole stays within 0.004 of one spot on a wheel run from p 0.799 to 0.8585, with no step at
  the 6→7 swap (8.34° to 8.35°).
- The camera turns at most 0.76° per 0.0005 of progress from the view over the Earth to the run-in
  (the pans turned up to 3°).
- The comet's chord crosses the top of the held frame from right to left (ndc y 0.65–0.9 at orbs
  39–44), over the galaxy's upper edge and clear of the giant.
- The dive is what it was. From orb 48 the hole grows in the middle to the mouth; the giant stands
  whole in front of the disk's glow, falls toward the hole from the mouth and slips behind the
  shadow's edge at p 0.8755; the hole fills the frame at 0.879, the ring of starlight closes, and
  the fold opens. The rail's 170° hairpin is taken inside the hole (`HAIRPIN_67`).

### Tests

- `odyssey-ch6-one-frame.test.js` (new; replaces `odyssey-ch6-one-hero.test.js`): no pans; the
  hole on the lock's spot at every orb from 39 to 48 and between them; the galaxy and the giant
  whole at 1464x958 and 16:9 and inside the frame from 4:3 to 21:9; the diagonal; the frame the
  same at orb 40 and orb 48; the giant lit from the side; the orb underfoot and the next orb in
  the frame; the turn under 1.2° per 0.0005; and the giant's draw depth (where it stands until the
  hole has light, its whole face this side of the light from orb 46 through the fall, no step,
  true depth at the fall's end).
- `odyssey-ch6-close-ups.test.js`: each hero whole in the free frame beside the card; the hole on
  the orb's right whichever side of the rail it lies on.
- `odyssey-seam-camera-continuity.test.js`: the 6→7 seam's aim limit (7° per 0.001) holds to where
  the hole is centred (`CH7_FALL.centred`); past it, inside the hole, the limit is 26°.
- `odyssey-ch6-hero-framing.test.js`: all three heroes inside the frame through the whole chapter.

### Left as it is

- With the level card open the lens shifts to the free frame, so the hole sits at ndc x −0.25 and
  the giant's outer ring runs under the card. The body stays clear of it.
- In the hole's close-ups (orbs 43–48) the galaxy's upper arm reaches under the header.
- The giant's rings and air write no depth, so where the hole's glow is brightest it still lies
  over them. The body and the moons are in front.
- `?odysseyHoleHangs=0` no longer shows the picture from before this section: the seats and the
  aim are solved for the hanging hole.

## §16. Chapter 6, longer in space (2026-12-07)

Olov, the same day the hero frame "looks amazing and perfect": "I want to make chapter 6 a bit
longer in space. Right now we have too many orbs packed into a short distance, so I want the path
to be longer, with a bit more space between the orbs ... keeping it as visually stunning as it is
now." The calls taken: 1.75 times as long, even gaps between the orbs, the far scene keeps pace with
the eye, and the run-in from orb 48 into the mouth stays as it is.

### The longer rail

- **The stretch** (`CH6_SPACE_STRETCH`, `transitions/odyssey-space-stretch.js`). From orb 35 (the
  5→6 boundary) to orb 48's park (`runIn` 0.0095 before chapter 7's start) the rail is 1.75 times
  as long in the world, +204 u. Its extra world is a monotone cubic through the orbs, so every gap
  from orb 35 to orb 48 is 36.7 u. Before, they were ~23 u, and 42→43→44 were 11.5 u. The rate
  never drops under 1, so the eye's world speed never jumps.
- **Progress is unchanged.** The chapter keeps its share of progress and every orb keeps its
  progress, so every beat, shot and close-up keyed to progress is unchanged. Only the world moves,
  as on the fold's and the city's longer rails.
- **The re-paced rail** (`OdysseySpaceRepacedCurve`, `odyssey-space-repaced-curve.js`). It is
  today's point plus the stretch's offset (a Hermite table of 4096 samples), with today's tangents.
  From the run-in on, it is today's rail moved by one offset, so the dive, chapter 7 and chapter 8
  are today's, moved. The fold's and the city's rails are laid over it (`baseCurve`), and
  `rawCurve` is today's rail. The forest's visibility stamp reads today's rail
  (`getOdysseyRawPathCurve`).
- **Travel weighs the world:**
  - the wheel's pace (`railStretchRate` = space × fold × city)
  - the idle drift
  - orb trips (`odyssey-travel-measure.js`, `spaceTravelDistance`)
- `?odysseySpaceStretch=<k>` sets the rate for a session; 0 or 1 lays today's rail.

### The far scene keeps pace

On the longer rail the eye stands ~200 u off today's spot by orb 48, and the hero frame (§15) was
solved from today's eye.

- **The carry.** The eye's offset from today's rail at its progress is `railCarry`. It is published
  on `camera.userData.railCarry` and read through `resolveRailCarry`.
- **Chapter 6 is drawn for today's eye.** The chapter is drawn for `OdysseyTodayCamera`
  (`composition/odyssey-today-camera.js`, the render camera moved back by the carry), and its group
  then stands at rest + carry. So from every eye the galaxy, the giant and the hole stand where they
  stood in today's frame.
- **What still moves.** The motes stay fixed in the world: they, the orbs and the rail show the eye
  moving.
- **The hole across the seam.** The hole's hand-over record is in world coordinates, and chapter
  7's hanging place is today's place plus the carry, so the hole is one object across the 6→7 seam
  as before (§12, §14).
- **The omen's traced hole is traced to where it is drawn.** Its lens reads the hole's place during
  the chapter's update, before the group is moved on by the carry, and the rays start at the real
  eye. `placeHole()` reads the place again after the move (see "The pop at orb 46" below).
- **The corridor field** carries chapters 6 and on.
- **The camera's path table.** `_buildPathLut` holds today's rail, and `getPathDataAt` adds the
  exact offset where it is read. Sampled into the Float32 table and interpolated, the longer rail
  put the eye up to 0.069 u off its carried pose and turned it 3e-4 rad. Eye less carry is now
  today's eye to 2.5e-13.

### The wheel at full speed (the owner's trial)

Olov: "now when we scroll full speed in space we get sucked in the black hole so quickly, or
atleast everything feels very abrupt if we scroll full speed with the track pad." Both causes were
there on today's rail too; the longer chapter made them plain.

- **The lead was progress.** A wheel's target may run ahead of the eye by 1.25 s of travel at the
  speed cap, 0.0775. That was counted in progress while the cap is paced. On chapter 6's longer rail
  that is two thirds of the chapter: a swipe let go at orb 44 glided 0.076 on in 4 s, into the
  tunnel. The lead is now walked by the pace, as the wheel itself is (`_pacedLeadEnd`), so a glide
  is as long in the world and in time everywhere. Through the climb into space it had run ~8 s.
- **Nothing slowed the swallow.** From orb 48's park the hole grows from 8.4° to 72° within 0.019
  of progress (`CH7_APPROACH`), and the plunge's bell is centred past it. At the cap the swallow
  took 0.57 s. `odysseyScrollPace` now weighs the hole's growth on screen as it weighs the climb's:
  |d ln radius| per 0.01 at `holeRate` 0.33 (the climb's rate) halves the wheel.
- **The ease.** The growth starts at once at orb 48's park and stops at once at the horizon, so it
  is read through a Hann window `holeWindow` 0.008 either side. The wheel eases in from just past
  orb 47, with the hole still at rest.

| Full-speed wheel (real game, 30 fps) | Before | Now |
|---|---|---|
| Let go at orb 44: glides on | 0.076 in 4.0 s, to p 0.906 (in the tunnel) | 0.040 in 2.8 s, to p 0.8697 (short of the mouth) |
| Held: orb 48 → mouth | 0.17 s | 0.41 s |
| Held: mouth → the hole fills the frame (p 0.879) | 0.29 s | 0.77 s |
| Held: the hole 8.4° → 43.6° on screen | 0.53 s | 1.35 s |
| The eye through the run-in / at the rim | 142 / ~95 u/s | 58–121 / 32–43 u/s |

On the pace alone, at the cap, orb 48's park to the horizon takes 0.57 s before and 1.37 s now. The
hole's fastest growth on screen is 13.6 e-folds a second before and 6.5 now. The camera controller
alone at 60 Hz, let go at the cap:

| Let go at orb | Comes to rest at | The hole's radius there |
|---|---|---|
| 40 | p 0.8377, between orbs 45 and 46 | at rest |
| 44 | p 0.8682, the run-in | 12° |
| 46 | p 0.8748 | 21° |
| 48 | p 0.8795 | 49° |

### The pop at orb 46 (the owner's trial)

Olov, trying the longer rail with a trackpad: the hole should be "smooth and does not lock and
change shape, position suddenly. it is like a sudden jump where it changes size", and "It pops close
to orb 46". The omen hands the hole to chapter 7 at the 6→7 seam (p 0.849, just past orb 46). In the
real game (fresh load, a trip to orb 44, full-speed swipes on) that swap had two faults.

- **The omen was traced to the wrong place.** This came from this section's own work.
  - Chapter 6 draws for today's eye, and its group is moved on by the carry afterwards.
  - The omen's traced lens (`odyssey-great-hole-lens.tsl.js`) reads the hole's place from its mesh
    in `update()`, which runs before that move. The rays start at the real eye, so the traced hole
    was the carry nearer than its own shadow.
  - By orb 46 it showed 8.7° round a 7.1° shadow, a tenth of the frame's height lower. Chapter 7's
    hole, placed right, took over 18 % smaller and higher in one frame. The error grew with the
    carry from orb 35 on, so the hero frame on the longer rail showed the hole too large as well.
  - Fix: the lens's `placeHole()` reads the place again once the group stands at rest + carry
    (`updateCosmicExpanseEnvironment`). A move changes neither the size nor the disk's frame.
  - At the swap the traced hole now goes from 7.10° to 7.15°, the approach's own growth in a frame,
    and moves 3e-4 of the frame's half-width. Orbs 40, 44 and 46 on the longer rail and on today's
    (`?odysseySpaceStretch=0`) show the galaxy, the giant and the hole in the same place, at the same
    size, to 0.001.
- **Chapter 7 was drawn before it had compiled.**
  - The drain compiles and warms chapters only while the player is idle (`_canRunBackgroundTask`).
    With the wheel going from the trip on, chapter 7 was first drawn at 9.15 s un-compiled and was
    warmed at 12.81 s, after the swipes.
  - The live map makes pipelines async and skips a draw until its pipeline is ready, so the hole
    was gone for two frames.
  - Fix: within a seam's preload distance (`_ensureBoundaryAssets`) both its chapters compile now,
    wheel or not (`_warmChapterAhead`). It uses the live-loop-safe compile a glide already runs
    under, and the warm render follows while no glide flies. Chapter 7 is drawn from 0.0222 before
    its boundary and preloaded from 0.07, so the compile has 0.048 of progress to run in.
  - A trip warms the seams where it ends as it sets out: a trip inside chapter 6 to orb 47 or 48
    ends where chapter 7 is drawn, and no glide compile covers a trip inside one chapter.
  - In the same run chapter 7 compiled at 5.4 s, during the trip to orb 44, and was warmed as the
    trip landed (7.2 s). The swap at 9.5 s changed the frame by 4.7 (mean luma step, the frames on
    either side 3.5–4.4). Before, it changed by 20–22, then came two frames without the hole.

### Measured (real game, 1464x958, 30 fps, idle drift)

| | Today's rail | Longer rail |
|---|---|---|
| Orb 35 → orb 48 | 122.4 s | 202.7 s (×1.66) |
| Orb 39 → orb 48 (the held frame) | 81.7 s | 144.3 s (×1.77) |
| Gaps, orbs 37–47 | 9.7–10.2 s, two of 4.9 s (42→43→44) | 14.9–15.8 s |
| The eye's world speed | 2.0–2.4 u/s | 2.1–2.4 u/s |
| The hole in the held frame (ndc) | x −0.001..0.013, y −0.031..−0.020 | x −0.003..0.013, y −0.031..−0.019 |

- The far scene is the same picture at every orb. The heroes' directions in the close-ups agree
  to 1e-4. A close-up's own pose moves with time, so frames taken a moment apart differ.
- The same draw calls. 1.5 % more triangles: the rail's rings, more of them through chapter 6, as
  far apart in the world as elsewhere.
- No console errors; only the old `THREE.Clock` deprecation warning.

### Tests

- `odyssey-space-longer.test.js` (new):
  - the schedule (orb 35 to the run-in, the gaps evened on the live layout, its extra world the
    integral of its rate, clear of the fold, a rate of 1 laying today's rail)
  - the re-paced rail (today's to the bit before orb 35, today's direction at every progress, one
    offset from the run-in on, every gap as long in the world, the journey's scale kept)
  - the fold and the city laid on it, chapters 7 and 8 moved with it, the carry, the rail's rings
- `odyssey-space-keeps-pace.test.js` (new):
  - The camera moved back by its carry is today's camera, parked from the 5→6 seam to the mouth
    and through a glide into a close-up and back. The eye matches to 1e-6, and so does the turn,
    except while `RAIL_END_AIM` holds (5e-4 rad).
  - The heroes are today's in the world (to 1e-6) and on the screen.
  - The omen's traced hole is traced to where it is drawn, and from the eye it is today's: its
    place from the eye, its size and its disk's frame. Without `placeHole()` it is 62.6 u off.
  - today's camera stand-in
  - the corridor's backdrop carried
  - trips eased in the world
- `odyssey-scroll-pace.test.js`:
  - New: the swallow at the cap (over 1.25 s; the run-in over 0.38 s; the fastest growth under 7
    e-folds a second).
  - New: the lead the same in the wheel's measure on open path, on chapter 6's rail, in the climb
    and backwards.
  - New: a swipe let go at the cap at orb 40 rests with the hole at rest; at orb 44, short of the
    mouth.
  - Changed: "a breath, not a brake" now ends where the hole's window begins.
- `odyssey-chapter-readiness.test.js`, new: the chapter the eye nears compiles under the wheel.
  - It compiles only inside the seam's preload distance, once, with the drain's gate closed, and is
    then warmed.
  - Under a glide it compiles but is not warmed.
  - A failed compile is tried again a second later, not on every frame.
  - Nothing happens before the board is live or with the live compile off.
  - The drain does not warm a chapter twice.
  - `travelToLevel` warms the seams where it ends before the glide.
- Restated to read chapter 6's places through the carry:
  - `odyssey-ch6-hero-framing`, `odyssey-ch6-one-frame`
  - `odyssey-great-hole-handover`, `odyssey-hole-hangs`, `odyssey-seam-camera-continuity`
  - `odyssey-planetrise`, `odyssey-deep-space-beats`, `odyssey-eyes-open`, `odyssey-giant-eclipse`
  - `odyssey-space-alive`, `odyssey-stars-before-dark`, `odyssey-planet-aurora-gate`,
    `odyssey-breach`
  - `odyssey-fold-longer`, `odyssey-city-longer`
  - `odyssey-board-controller`, `cosmic-expanse-environment`

### Left as it is

- **The rail's end is farther from the hole's centre** than on today's rail. It is up to 0.53
  shadow radii at the chapter's start (0.35 today) and 0.39 against 0.29 at orb 46, and the same by
  orb 48. The limit in `odyssey-ch6-hero-framing.test.js` is 0.55, from 0.4. The hole keeps pace;
  the rail really is longer.
- **`RAIL_END_AIM` aims at the drawn rail's end**, which is the longer rail's. From p 0.849 to orb
  48's park the camera turns up to 3e-4 rad (0.02°) off today's view.
- **Trips into orbs 36 and 37 swing the view 11–13° a frame**, on both rails. This is older than
  this section and not part of it.
- **A swipe let go at the cap from orb 46 on still glides past the mouth**, to a hole of 21°–49°.
  That is as far in the world as a glide anywhere, and the idle drift takes the eye on from there.
- **The hole's last growth is still fast at the cap.** From 53° to 72° (the rim crossing the
  frame's corners) it runs at ~6.5 e-folds a second, because the wheel's floor (0.15) holds there.
  Trips linger at the rim (the beat in `CH7_PLUNGE_TRAVEL`); the wheel does not.
