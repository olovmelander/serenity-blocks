# Theme icon audit (2026-10-23)

**A record.** All 63 theme icons (`src/themes/<id>/<id>-theme-icon.png`) were reviewed against
the worlds they stand for, and the ten that did not show their theme well were re-baked from the
shipping world. The other 53 were kept.

![Before and after](theme-icon-audit-captures/before-after.jpg)

## How the icons were judged

- Every icon at about 230 px and at the picker's size (~88 px), on the picker's dark ground, beside its
  neighbours.
- Every doubtful icon beside a fresh frame of its theme's current world (the playground at
  `36905f74`, `t=20`, High, a private dev server with its own dependency cache, the RTX adapter).
  Several worlds had been rebuilt since their icon was made.
- The new icons in the real game's Serenity Hub → Themes tab (a wide card that shows the middle
  band of the round image) and in the full picker line-up. No console errors in any capture.

## What changed

| theme | the old icon | the new icon |
| --- | --- | --- |
| Ocean | A coral close-up over a sickly iridescent sand smear; no water, no light. | The reef canyon as the game shows it: a manta in the light shafts, the coral wall and an elkhorn fan on the left, the silver school and the surface. |
| Sunfall | A blown-out white column in grey murk. | The doline from the game's eye under Amber Slant light: lianas in front, a warm defined column through the cloud deck landing gold on the canopy, the skylight's trees at the top. |
| Astral Weave | A square image, not a disc (the only one in the picker). | The same loom, rings and nebula as a disc. |
| Rainbark | An abstract bark close-up that did not read as a tree at picker size. | A painted trunk (lime, rust, maroon and slate peel) beside the misty sunlit grove. |
| Luminous Tides | A flat blue strip with a flock over it, chosen from SwiftShader renders. | The dusk beach: palms, the afterglow and a line of glowing surf curving in from the trees. |
| Nimbus Veil | A grey cartoon cloud with a white rim, in a style no other icon uses and from before the theme's rebuild. | The golden sea of cloud: the low sun, a towering cumulus and the cloud floor. |
| Tornado | A funnel wrapped in six neon ribbons, reading as a candy stripe. | The storm over the wheat at golden hour, holding two ribbons (the theme's lock signature, kept to a hint). |
| Thermal Bloom | The prismatic spring at the bottom under a flat grey basin taking the top half. | The spring at the centre: its rings, steam over the pool and the orange runoff channels. |
| Chromatic Impasto | A fisheye whorl that went beige and muddy at picker size. | The painting as it is: bold red, blue, teal, yellow and pink strokes round the dark green whorl. |
| Nebula Flow | The pillar crossed by a pink falling-piece trail that read as a stray laser. | The pillar's head against the blue nebula with its diffraction-spiked stars. |

Both copies were replaced: `src/themes/<id>/` (the one the build reads) and
`public/assets/themes/` (kept with the same bytes by convention). The public copy of Shifting
Sands, still the image from before its 2026-10-01 rebuild, was brought in line with its theme
folder. `public/assets/themes/forest-theme-icon.png` was left alone on purpose:
`scripts/build-win.mjs` used it as the Windows application icon. (Superseded 2026-10-25: the
Windows icon is now the app mark, `docs/desktop-icons.md`.)

## Recipes

Frames from `/playground.html?effect=<id>&hud=0&<query>`, in a shown, off-screen Electron window
at device scale 1 (`force_high_performance_gpu`), 1024 × 1024 unless noted, 3 s after
`__PLAYGROUND_READY__` (Sunfall also waits for `diagnostics().assets === 'ready'`). The bake takes
a square of `crop` × the frame's short side centred at (`cx`, `cy`), resamples it to 512 px, applies
per channel `v = v^(1/gamma)`, then contrast about mid-grey, then saturation about Rec. 709 luma,
and cuts a disc with a 1.5 px anti-aliased edge on a transparent ground.

| theme | query | crop, centre | contrast, saturation, gamma |
| --- | --- | --- | --- |
| ocean | `t=20&icon=1&iconFov=50&iconYaw=0.3&iconPitch=-0.06&visit=mantaLoop&visitK=0.45` | 0.96 | 1.20, 1.28, 0.92 |
| sunfall | `t=20&eye=0,0,0&look=-185,10,-420,44&station=amber-slant` | 0.96 | 1.25, 1.35, 0.80 |
| astral-weave | `t=20` | 0.98 | 1.08, 1.12, 1 |
| rainbark | `t=20&icon=1&iconFov=54&iconYaw=14&iconPitch=8` | 0.96, (0.45, 0.5) | 1.12, 1.25, 1 |
| luminous-tides | `t=42` at 2400 × 1350 | 0.85, (0.66, 0.42) | 1.15, 1.25, 1 |
| nimbus-veil | `t=20&board=0` | 0.96 | 1.10, 1.15, 1 |
| tornado | `t=20&icon=1&iconFov=40&locks=2` | 0.96 | 1.12, 1.15, 1 |
| thermal-bloom | `t=20&icon=1&iconFov=46&iconPitch=-4&heat=0.8&breath=0.7` | 0.96, (0.5, 0.53) | 1.10, 1.12, 1 |
| chromatic-impasto | `t=20` | 0.98 | 1.05, 1.08, 1 |
| nebula-flow | `t=20&icon=1` | 0.96 | 1.10, 1.15, 1 |

Notes from the search:

- Sunfall's own `icon=1` lens (from over the void) frames the column as a wide flat block; every
  station and weather tried there looked like the old icon. The game's eye with a 44° lens puts the
  hanging lianas in front and narrows the column, and Amber Slant warms it. A gamma below 1 darkens
  the walls so the light carries.
- Ocean: a turn of 0.3 rad to the left brings the coral wall into frame; of the sea's visits, the
  looping manta is the one that sits in open water inside the disc.
- Luminous Tides: the icon lens looks at the breaking wave from the side (a flat band). The wide
  frame, cropped toward the palms, is the beach; at `t=42` the glowing surf draws one long curve.
- Chromatic Impasto's `icon=1` lens now frames a black margin beside the painting; the plain square
  frame was used instead.

## Kept, and why

The other 53 icons already show their theme's world and read at picker size. Some were looked at
closely and kept on purpose: Cosmic Noir (monochrome by design, and the lantern reads), Grainfields,
Halcyon Apex, Spring, Stillwater, Sunbraid and Verdant Hills (each shows the theme's own scene or
its signature event). Forest, Shifting Sands, Winter, Vesper Chrysalis and the other themes rebuilt
after their icon was made still match their worlds.

## Not done

- The Odyssey orbs reuse these files through `theme-icon-resolver.js`; they were not captured
  separately.
- The other images in `public/assets/themes/` (`astral-weave-icon.png`, `blood-moon-icon.png` and
  the six `*-hub-icon.png`) are referenced by nothing and were left as they are.

## 2026-12-02: Winter re-baked, Stellar Velocity kept

Pass 7 of the 2026-11-30 UI audit (`docs/MENU_UI_OVERHAUL_2026-10.md` §10) flagged twelve icons
whose worlds had changed a lot since their bake, Winter among them, and Winter and Stellar Velocity
for their palettes. The icon now
feeds three things: the picker and Hub card, the Odyssey orb and its passage colours, and, since
2026-12-01, the solo HUD's world key (§11 there). A stale icon is wrong in all three places. The
first two to be checked were Winter and Stellar Velocity.

**Winter: re-baked.** The old icon was the fox of light alone, a neon-green spirit from the
contour-veil era (the recipe in `docs/WINTER_FOX_FIRES_OVERHAUL_2026-10.md`). Today's world is a
white spruce valley under the aurora, with a moon, an arctic fox and a polar bear. The new icon is
that valley in the deepest hour, with clear air and curtains. The fox of light is halfway across
the sky on a four-line clear, so the theme's idea ("fox fires") is still the subject. On the snow,
the bear stands up to watch it and the fox stands below.

| theme | query | crop, centre | contrast, saturation, gamma |
| --- | --- | --- | --- |
| winter | `t=20&still=1&level=5&weather=clear&form=curtains&event=quad&lines=4&eventAge=5&icon=1&iconFov=46&iconYaw=-0.22&iconPitch=0.12` | 0.96 | 1, 1, 1 |

- **Capture:** 1024 × 1024 at High through `.claude/skills/webgpu-threejs-tsl/scripts/shot.mjs` (a
  private headless Chrome on the RTX, `maxFps=30`, 4.5 s settle, clean console), on a private dev
  server.
- **Disc:** the alpha was copied from the old icon, so the disc is exactly the same. The PNG was
  re-packed losslessly (373 KB).
- **Rejected framings:**
  - The rest view: reads as a generic snowfield at 88 px.
  - The bear or fox lens: white on white.
  - The lighter hours: too little contrast between sky and snow.
  - The spirit earlier in its run (`eventAge=3.5`): its head leaves the disc.
- **Palette:** the passage palettes were re-baked. Winter's row went from `#c2fefb #2decb0 #5597b8
  #2f618c` to `#aafaef #7d96c0 #51efb8 #506c91`.
  - The body is now the snow's lavender blue, not neon green.
  - The world key went from steel blue `#5597b8` (invisible on the rail over Winter's blue sky) to
    the aurora's green `#51efb8`.
  - The HUD labels went from `#8eb6bf` to `#81babc`.
- **Baked twice:** Winter's moon was rebuilt on main the same day (#407), so the icon was captured
  again with the same recipe after syncing. The values above are from that second bake.

**Stellar Velocity: kept.** The audit compared its icon (rainbow rings round a white sun) with a
frame that had no pieces laid. The rings are the hoops that locked pieces lay on the course, and
they are still in today's world. A fresh frame with ten locks (`t=20&icon=1&iconFov=36&locks=10`)
gives almost the same picture as the icon. The six voyage regions all read the same at 88 px (a
white sun in teal cloud). The level palettes (violet, amber) are the run's later colours, not its
first look. The starbow streaks (`combo=8`) read as speed but go hazy and busy at picker size. The
icon and its palette row stay as they are.

## 2026-12-02: the other eleven re-baked

The owner asked for the eleven remaining icons the audit had flagged to be fixed. Each was set
beside fresh frames of its world, taken at rest, at other hours and weathers, and in its events.
Every one was re-baked.

The method was Winter's:
- **Capture:** 1024² (or 1920 × 1080 where noted) at High, `maxFps=30`, a clean console.
- **Disc:** the alpha was copied from the old icon.
- **Size:** each was re-packed losslessly. The files are 275–434 KB; Verdant Hills and Stillwater
  grew by a few KB, and the rest got smaller.
- **Judging:**
  - at 88 px, against six or so neighbours;
  - on the Hub card (the band from y 0.235 to 0.765);
  - in the real Hub's Themes tab.

| theme | query | frame | crop, centre | contrast, saturation, gamma |
| --- | --- | --- | --- | --- |
| fall | `t=20&level=2&air=0&eye=0,2.6,22&at=-10,6.5,-30&fov=60` | 1024² | 0.96 | 1.12, 1.15, 0.92 |
| golden-forest | `t=20&air=still&look=-21.5,9.7,-41.5,34` | 1024² | 0.96 | 1.15, 1.12, 0.88 |
| painted-ages | `t=20&hour=3&look=-120,140,-380,38` | 1024² | 0.96 | 1.12, 1.10, 0.95 |
| sakura-twilight | `t=20` | 1920 × 1080 | 0.96, (0.42, 0.5) | 1.10, 1.15, 0.95 |
| summer | `t=20&icon=1&weather=2&fov=40` | 1024² | 0.96 | 1.10, 1.15, 0.92 |
| spring | `t=20&icon=1` | 1024² | 0.86, (0.5, 0.46) | 1.08, 1.12, 0.95 |
| verdant-hills | `t=16&icon=1&fov=28&event=double&kites=7&eventAge=2.6` | 1024² | 0.82, (0.45, 0.58) | 1.08, 1.12, 0.95 |
| rainbow-terraces | `t=30&hour=0&combo=13&held=6` | 1920 × 1080 | 0.90, (0.30, 0.48) | 1.08, 1.15, 0.92 |
| forest | `t=20&owlHold=1&owlCam=5&owlTilt=-15` | 1024² | 0.90, (0.52, 0.48) | 1.12, 1.15, 0.88 |
| high-coast | `t=10&look=0,148,-98,62` | 1024² | 0.96 | 1.15, 1.20, 0.92 |
| stillwater | `t=18&kin=0.6&scene=visit@2&air=still&visitors=0` | 1920 × 1080 | 0.75, (0.77, 0.47) | 1.06, 1.08, 1 |

What each shows now, and what the old one lacked:
- **Fall:**
  - **now:** the red maple at amber hour, with the stump, its leaning bough, the path, the golden grass
    and the orange oak;
  - **lacked:** the old icon was a close-up of the old grove's maple with glowing star leaves.
- **Golden Forest:**
  - **now:** a long lens on the sun's orb over the islet's leaning pine, with the cloud bars and the sun's
    path on the mirror;
  - **lacked:** the old icon was a flat yellow haze with no orb, and its ripple rings are not in the
    rest view.
- **Painted Ages:**
  - **now:** the strata peaks and the knoll in afternoon light, under cumulus;
  - **lacked:** the old icon's rainbow now comes only after a chain or a perfect clear, and its banks
    and valley floor have changed.
  - **rejected:** a high-day pick with the knoll in full stripes was a mass of stripes at 88 px and on
    the Hub card.
- **Sakura Twilight:**
  - **now:** the lantern lake with the snow-cone mountain, the torii and the cherries, from the game's
    landscape eye;
  - **lacked:** the old icon was a blossom close-up with no mountain.
  - **rejected:** a portrait framing with the full moon would have made a fourth moon icon (Winter,
    Forest and Wolfhour have one).
- **Summer:**
  - **now:** the maypole with the sun in its wreath, today's fan of rays and side-lit cumulus;
  - **lacked:** the old icon's cream sky predates the rebuilt sky.
  - **note:** the 2026-10 "pole larger" reason to keep it no longer holds at `fov=40`. The gain is
    modest.
- **Spring:**
  - **now:** the fall from the knoll in the morning, with its spray bow, the deep sky and the meadow;
  - **lacked:** the old fall was a blown-out white block with no bow.
- **Verdant Hills:**
  - **now:** the kites over the river valley under today's deep blue sky and heaped cumulus;
  - **lacked:** the old icon was kite tails over a flat white sky.
  - **crop:** cut lower than the first pick, so that the hills, not the sky, are the passage's body
    colour. `odyssey-passage-palettes.test.js` holds that.
- **Rainbow Terraces:**
  - **now:** the game's rest camera at Jade morning, the look a session opens on: the Mother Isle and
    its fall, the chain's double bow past the storm cloud;
  - **lacked:** the old icon was the Rose hour only.
  - **owner call:** a Rose version of today's world is on the review page.
- **Forest:**
  - **now:** the eagle owl on its limb before the full moon, in the elder spruce's boughs;
  - **lacked:** the old icon predates the owl. Today's `icon=1` lens still gives the old picture.
- **High Coast:**
  - **now:** the Blender pine, the lit cliff, the islands and the low sun's glitter;
  - **lacked:** the old icon has the built pine from before 2026-11-17, and lock rings on its sea.
- **Stillwater:**
  - **now:** the visit, the spirit before the troll and his lantern on the threaded mirror, the spruce
    wood behind;
  - **lacked:** the old icon (the spirit alone on flat teal) predates the wood and the troll. It was
    the cleaner read at 88 px, but no longer this world.

The passage palettes were re-baked. The solo HUD's world key moved with them; every contrast floor
and the coral guard still hold (`world-key.test.js`). Key changes:

| theme | before | after |
| --- | --- | --- |
| Fall | `#dbb380` | `#c99a5f` |
| Golden Forest | `#e3bb76` | `#edc886` |
| Painted Ages | `#7e8aca` | `#ddae72` |
| Sakura Twilight | `#aa6fae` | `#9570a0` |
| Summer | `#6b9911` | `#648b1c` |
| Spring | `#6c8b3b` | `#71884c` |
| Verdant Hills | `#b28449` | `#99adcb` |
| Rainbow Terraces | `#a26e8b` | `#8aa8bf` |
| Forest | `#a7b5c5` | `#a9bbce` |
| High Coast | `#a9762d` | `#757ab6` |
| Stillwater | `#cdb56a` | `#688381` |
